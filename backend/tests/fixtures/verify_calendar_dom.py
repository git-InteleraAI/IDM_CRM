import os
import sys
import time
import subprocess
import json
import http.server
import socketserver
import threading

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../frontend/dist"))
PORT = 51731

class SpaHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST_DIR, **kwargs)

    def do_GET(self):
        path = self.translate_path(self.path)
        if not os.path.exists(path) or os.path.isdir(path):
            self.path = "/index.html"
        return super().do_GET()

def start_server():
    server = socketserver.TCPServer(("127.0.0.1", PORT), SpaHandler)
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()
    return server

def inspect_calendar_layout(width, height, month, year):
    # JavaScript code to inspect the rendered calendar layout
    js_eval = """
    (() => {
        const modal = document.querySelector('[role="dialog"] > div');
        const grid = document.querySelector('.grid.grid-cols-7.pt-1');
        const footer = document.querySelector('[role="dialog"] > div > div:last-child');
        const header = document.querySelector('[role="dialog"] > div > div:first-child');
        const dateCells = Array.from(grid ? grid.children : []);

        const modalRect = modal ? modal.getBoundingClientRect() : null;
        const gridRect = grid ? grid.getBoundingClientRect() : null;
        const footerRect = footer ? footer.getBoundingClientRect() : null;
        const headerRect = header ? header.getBoundingClientRect() : null;

        const firstCell = dateCells[0] ? dateCells[0].getBoundingClientRect() : null;
        const lastCell = dateCells[dateCells.length - 1] ? dateCells[dateCells.length - 1].getBoundingClientRect() : null;

        // Check if last cell is clipped by modal or footer
        const lastCellFullyVisible = lastCell && footerRect && modalRect ? (
            lastCell.bottom <= footerRect.top + 2 &&
            lastCell.bottom <= modalRect.bottom &&
            lastCell.bottom <= window.innerHeight
        ) : false;

        const footerDoesNotOverlapGrid = footerRect && gridRect ? (
            footerRect.top >= gridRect.bottom - 2
        ) : false;

        const modalFitsInViewport = modalRect ? (
            modalRect.top >= 0 &&
            modalRect.bottom <= window.innerHeight
        ) : false;

        const noModalVerticalScrollbar = modal ? (
            modal.scrollHeight <= modal.clientHeight + 2
        ) : false;

        const noModalHorizontalScrollbar = modal ? (
            modal.scrollWidth <= modal.clientWidth + 2
        ) : false;

        return {
            windowSize: { width: window.innerWidth, height: window.innerHeight },
            modalHeight: modalRect ? modalRect.height : 0,
            modalBottom: modalRect ? modalRect.bottom : 0,
            gridHeight: gridRect ? gridRect.height : 0,
            gridBottom: gridRect ? gridRect.bottom : 0,
            footerTop: footerRect ? footerRect.top : 0,
            cellCount: dateCells.length,
            rowCount: Math.ceil(dateCells.length / 7),
            firstCellRect: firstCell,
            lastCellRect: lastCell,
            lastCellFullyVisible,
            footerDoesNotOverlapGrid,
            modalFitsInViewport,
            noModalVerticalScrollbar,
            noModalHorizontalScrollbar
        };
    })()
    """

    # We use a small html wrapper or chrome remote debugging to execute JS
    # Instead, we can write a tiny node script or use chrome with --remote-debugging-port
    pass

def main():
    print("Testing DOM metrics...")
    server = start_server()
    time.sleep(1)

    # We can use node with fetch/puppeteer or a light node CDP script to query the browser DOM directly
    cmd = [
        "node", "-e", f"""
        const http = require('http');
        const {{ spawn }} = require('child_process');

        async function run() {{
            const tests = [
                {{ width: 1920, height: 1080, month: 10, year: 2026, label: "Nov 2026 (5 rows) @ 1920x1080" }},
                {{ width: 1600, height: 900, month: 10, year: 2026, label: "Nov 2026 (5 rows) @ 1600x900" }},
                {{ width: 1366, height: 768, month: 10, year: 2026, label: "Nov 2026 (5 rows) @ 1366x768" }},
                {{ width: 1280, height: 720, month: 10, year: 2026, label: "Nov 2026 (5 rows) @ 1280x720" }},
                {{ width: 1366, height: 768, month: 11, year: 2026, label: "Dec 2026 (5 rows) @ 1366x768" }},
                {{ width: 1366, height: 768, month: 7, year: 2026, label: "Aug 2026 (6 rows!) @ 1366x768" }},
                {{ width: 1280, height: 720, month: 7, year: 2026, label: "Aug 2026 (6 rows!) @ 1280x720" }},
                {{ width: 1024, height: 768, month: 10, year: 2026, label: "Nov 2026 @ 1024x768 Tablet" }},
                {{ width: 390, height: 844, month: 10, year: 2026, label: "Nov 2026 @ 390x844 Mobile" }}
            ];

            let allPassed = true;
            for (const t of tests) {{
                const port = 9222;
                const chrome = spawn({json.dumps(CHROME_PATH)}, [
                    '--headless=new',
                    '--no-sandbox',
                    '--disable-gpu',
                    `--remote-debugging-port=${{port}}`,
                    `--window-size=${{t.width}},${{t.height}}`,
                    `http://127.0.0.1:{PORT}/calendar-preview?month=${{t.month}}&year=${{t.year}}`
                ]);

                await new Promise(r => setTimeout(r, 1200));

                try {{
                    const listRes = await fetch(`http://127.0.0.1:${{port}}/json`);
                    const targets = await listRes.json();
                    const target = targets.find(t => t.type === 'page');

                    if (!target || !target.webSocketDebuggerUrl) {{
                        console.error("No target found for", t.label);
                        continue;
                    }}

                    // Connect via built-in WebSocket
                    const ws = new WebSocket(target.webSocketDebuggerUrl);

                    const metrics = await new Promise((resolve, reject) => {{
                        ws.addEventListener('open', () => {{
                            ws.send(JSON.stringify({{
                                id: 1,
                                method: 'Runtime.evaluate',
                                params: {{
                                    expression: `(() => {{
                                        const modal = document.querySelector('[role="dialog"] > div');
                                        const grid = document.querySelector('.grid.grid-cols-7.pt-1');
                                        const footer = document.querySelector('[role="dialog"] > div > div:last-child');
                                        const cells = Array.from(grid ? grid.children : []);
                                        const modalR = modal ? modal.getBoundingClientRect() : null;
                                        const gridR = grid ? grid.getBoundingClientRect() : null;
                                        const footerR = footer ? footer.getBoundingClientRect() : null;
                                        const lastCellR = cells[cells.length - 1] ? cells[cells.length - 1].getBoundingClientRect() : null;

                                        return {{
                                            windowH: window.innerHeight,
                                            modalH: modalR ? modalR.height : 0,
                                            modalBottom: modalR ? modalR.bottom : 0,
                                            gridBottom: gridR ? gridR.bottom : 0,
                                            footerTop: footerR ? footerR.top : 0,
                                            lastCellBottom: lastCellR ? lastCellR.bottom : 0,
                                            cellsCount: cells.length,
                                            rowCount: Math.ceil(cells.length / 7),
                                            lastCellInsideModal: lastCellR && footerR ? lastCellR.bottom <= footerR.top + 2 : false,
                                            footerDoesNotOverlapGrid: footerR && gridR ? footerR.top >= gridR.bottom - 2 : false,
                                            modalInsideWindow: modalR ? modalR.bottom <= window.innerHeight : false,
                                            noScrollbar: modal ? modal.scrollHeight <= modal.clientHeight + 2 : false
                                        }};
                                    }})()`,
                                    returnByValue: true
                                }}
                            }}));
                        }});

                        ws.addEventListener('message', (event) => {{
                            const msg = JSON.parse(event.data);
                            if (msg.id === 1) {{
                                resolve(msg.result.result.value);
                                ws.close();
                            }}
                        }});

                        ws.addEventListener('error', reject);
                    }});

                    const passed = metrics.lastCellInsideModal && metrics.footerDoesNotOverlapGrid && metrics.modalInsideWindow && metrics.noScrollbar;
                    if (!passed) allPassed = false;

                    console.log(`[${{passed ? 'PASS' : 'FAIL'}}] ${{t.label}}:`);
                    console.log(`    Rows: ${{metrics.rowCount}} (Total ${{metrics.cellsCount}} cells)`);
                    console.log(`    Modal: ${{metrics.modalH}}px (Bottom: ${{metrics.modalBottom}}px, Viewport: ${{metrics.windowH}}px) -> Fits: ${{metrics.modalInsideWindow}}`);
                    console.log(`    Grid Bottom: ${{metrics.gridBottom}}px, Footer Top: ${{metrics.footerTop}}px -> No Overlap: ${{metrics.footerDoesNotOverlapGrid}}`);
                    console.log(`    Last Cell Bottom: ${{metrics.lastCellBottom}}px -> Visible & Inside Modal: ${{metrics.lastCellInsideModal}}`);
                    console.log(`    No Unwanted Scrollbar: ${{metrics.noScrollbar}}`);

                }} finally {{
                    chrome.kill();
                    await new Promise(r => setTimeout(r, 400));
                }}
            }}

            process.exit(allPassed ? 0 : 1);
        }}

        run().catch(e => {{ console.error(e); process.exit(1); }});
        """
    ]

    res = subprocess.run(cmd, text=True)
    server.shutdown()
    return res.returncode

if __name__ == "__main__":
    sys.exit(main())
