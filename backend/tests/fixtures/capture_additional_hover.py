import os
import sys
import time
import subprocess
import json
import http.server
import socketserver
import threading

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
ARTIFACT_DIR = r"C:\Users\Manu Mansoor\.gemini\antigravity\brain\2e601e6b-1a7b-4e7f-aca2-2ba38db8b7fe"
DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../frontend/dist"))
PORT = 51733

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

def main():
    print("Starting additional capture for 6-row month and mobile touch...")
    server = start_server()
    time.sleep(1)

    node_script = f"""
    const {{ spawn }} = require('child_process');
    const path = require('path');
    const fs = require('fs');

    const artifactDir = {json.dumps(ARTIFACT_DIR)};

    async function sleep(ms) {{
        return new Promise(r => setTimeout(r, ms));
    }}

    async function sendCdp(ws, method, params = {{}}) {{
        return new Promise((resolve, reject) => {{
            const id = Math.floor(Math.random() * 1000000);
            const handler = (event) => {{
                const msg = JSON.parse(event.data);
                if (msg.id === id) {{
                    ws.removeEventListener('message', handler);
                    if (msg.error) reject(msg.error);
                    else resolve(msg.result);
                }}
            }};
            ws.addEventListener('message', handler);
            ws.send(JSON.stringify({{ id, method, params }}));
        }});
    }}

    async function test6RowMonth() {{
        const port = 9224;
        const chrome = spawn({json.dumps(CHROME_PATH)}, [
            '--headless=new',
            '--no-sandbox',
            '--disable-gpu',
            `--remote-debugging-port=${{port}}`,
            `--window-size=1600,900`,
            `http://127.0.0.1:{PORT}/calendar-preview?month=7&year=2026`
        ]);

        await sleep(1500);

        try {{
            const listRes = await fetch(`http://127.0.0.1:${{port}}/json`);
            const targets = await listRes.json();
            const target = targets.find(t => t.type === 'page');

            const ws = new WebSocket(target.webSocketDebuggerUrl);
            await new Promise(r => ws.addEventListener('open', r, {{ once: true }}));

            // August 2026 (6 rows) - Normal
            const normalPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
            fs.writeFileSync(path.join(artifactDir, 'calendar_hover_aug2026_6rows_normal.png'), Buffer.from(normalPng.data, 'base64'));
            console.log('Saved: calendar_hover_aug2026_6rows_normal.png');

            // Find cell for August 31 (Row 6)
            const cellAug31 = await sendCdp(ws, 'Runtime.evaluate', {{
                expression: `(() => {{
                    const cells = Array.from(document.querySelectorAll('.rounded-xl.border'));
                    const cell = cells.find(c => c.innerText.includes('31') && c.innerText.includes('August Final Wrap Shoot'));
                    if (!cell) return null;
                    const r = cell.getBoundingClientRect();
                    return {{ x: r.left + r.width / 2, y: r.top + r.height / 2 }};
                }})()`,
                returnByValue: true
            }});

            if (cellAug31.result.value) {{
                await sendCdp(ws, 'Input.dispatchMouseEvent', {{
                    type: 'mouseMoved',
                    x: cellAug31.result.value.x,
                    y: cellAug31.result.value.y
                }});
                await sleep(400);

                const hoverAugPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
                fs.writeFileSync(path.join(artifactDir, 'calendar_hover_aug2026_row6_expanded.png'), Buffer.from(hoverAugPng.data, 'base64'));
                console.log('Saved: calendar_hover_aug2026_row6_expanded.png');
            }}

            ws.close();
        }} finally {{
            chrome.kill();
        }}
    }}

    async function testMobileTouch() {{
        const port = 9225;
        const chrome = spawn({json.dumps(CHROME_PATH)}, [
            '--headless=new',
            '--no-sandbox',
            '--disable-gpu',
            `--remote-debugging-port=${{port}}`,
            `--window-size=390,844`,
            `http://127.0.0.1:{PORT}/calendar-preview?month=10&year=2026`
        ]);

        await sleep(1500);

        try {{
            const listRes = await fetch(`http://127.0.0.1:${{port}}/json`);
            const targets = await listRes.json();
            const target = targets.find(t => t.type === 'page');

            const ws = new WebSocket(target.webSocketDebuggerUrl);
            await new Promise(r => ws.addEventListener('open', r, {{ once: true }}));

            // Normal mobile view
            const mobileNormalPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
            fs.writeFileSync(path.join(artifactDir, 'calendar_hover_mobile_normal.png'), Buffer.from(mobileNormalPng.data, 'base64'));
            console.log('Saved: calendar_hover_mobile_normal.png');

            // Tap on Nov 1 cell
            const cellNov1 = await sendCdp(ws, 'Runtime.evaluate', {{
                expression: `(() => {{
                    const cells = Array.from(document.querySelectorAll('.rounded-xl.border'));
                    const cell = cells.find(c => c.innerText.includes('1') && c.innerText.includes('Shoot'));
                    if (!cell) return null;
                    const r = cell.getBoundingClientRect();
                    return {{ x: r.left + r.width / 2, y: r.top + r.height / 2 }};
                }})()`,
                returnByValue: true
            }});

            if (cellNov1.result.value) {{
                // Simulate touch click
                await sendCdp(ws, 'Input.dispatchMouseEvent', {{
                    type: 'mousePressed',
                    button: 'left',
                    clickCount: 1,
                    x: cellNov1.result.value.x,
                    y: cellNov1.result.value.y
                }});
                await sendCdp(ws, 'Input.dispatchMouseEvent', {{
                    type: 'mouseReleased',
                    button: 'left',
                    clickCount: 1,
                    x: cellNov1.result.value.x,
                    y: cellNov1.result.value.y
                }});
                await sleep(400);

                const mobileTappedPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
                fs.writeFileSync(path.join(artifactDir, 'calendar_hover_mobile_tapped_expanded.png'), Buffer.from(mobileTappedPng.data, 'base64'));
                console.log('Saved: calendar_hover_mobile_tapped_expanded.png');
            }}

            ws.close();
        }} finally {{
            chrome.kill();
        }}
    }}

    async function main() {{
        await test6RowMonth();
        await testMobileTouch();
    }}

    main().catch(e => {{ console.error(e); process.exit(1); }});
    """

    res = subprocess.run(["node", "-e", node_script], text=True)
    server.shutdown()
    return res.returncode

if __name__ == "__main__":
    sys.exit(main())
