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
PORT = 51732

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
    print("Starting capture script for hover expansion...")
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

    async function run() {{
        const port = 9223;
        const chrome = spawn({json.dumps(CHROME_PATH)}, [
            '--headless=new',
            '--no-sandbox',
            '--disable-gpu',
            `--remote-debugging-port=${{port}}`,
            `--window-size=1600,900`,
            `http://127.0.0.1:{PORT}/calendar-preview?month=10&year=2026`
        ]);

        await sleep(1500);

        try {{
            const listRes = await fetch(`http://127.0.0.1:${{port}}/json`);
            const targets = await listRes.json();
            const target = targets.find(t => t.type === 'page');

            const ws = new WebSocket(target.webSocketDebuggerUrl);
            await new Promise(r => ws.addEventListener('open', r, {{ once: true }}));

            // 1. Capture Normal State (No hover)
            const normalPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
            fs.writeFileSync(path.join(artifactDir, 'calendar_hover_1_normal.png'), Buffer.from(normalPng.data, 'base64'));
            console.log('Saved: calendar_hover_1_normal.png');

            // Find cell with 1 event (Nov 1)
            const cell1Pos = await sendCdp(ws, 'Runtime.evaluate', {{
                expression: `(() => {{
                    const cells = Array.from(document.querySelectorAll('.rounded-xl.border'));
                    // Find Nov 1
                    const cell = cells.find(c => c.innerText.includes('1') && c.innerText.includes('Brand Kickoff Shoot'));
                    if (!cell) return null;
                    const r = cell.getBoundingClientRect();
                    return {{ x: r.left + r.width / 2, y: r.top + r.height / 2, r }};
                }})()`,
                returnByValue: true
            }});

            console.log('Nov 1 cell pos:', cell1Pos.result.value);

            // Hover over Nov 1
            if (cell1Pos.result.value) {{
                await sendCdp(ws, 'Input.dispatchMouseEvent', {{
                    type: 'mouseMoved',
                    x: cell1Pos.result.value.x,
                    y: cell1Pos.result.value.y
                }});
                // Wait for smooth transition (350ms)
                await sleep(400);

                const hover1Png = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
                fs.writeFileSync(path.join(artifactDir, 'calendar_hover_2_expanded_single_event.png'), Buffer.from(hover1Png.data, 'base64'));
                console.log('Saved: calendar_hover_2_expanded_single_event.png');
            }}

            // Find cell with multiple events (Nov 12)
            const cellMultiPos = await sendCdp(ws, 'Runtime.evaluate', {{
                expression: `(() => {{
                    const cells = Array.from(document.querySelectorAll('.rounded-xl.border'));
                    // Find Nov 12
                    const cell = cells.find(c => c.innerText.includes('12') && c.innerText.includes('events'));
                    if (!cell) return null;
                    const r = cell.getBoundingClientRect();
                    return {{ x: r.left + r.width / 2, y: r.top + r.height / 2, r }};
                }})()`,
                returnByValue: true
            }});

            console.log('Nov 12 cell pos:', cellMultiPos.result.value);

            if (cellMultiPos.result.value) {{
                // Smoothly move mouse from Nov 1 to Nov 12
                await sendCdp(ws, 'Input.dispatchMouseEvent', {{
                    type: 'mouseMoved',
                    x: cellMultiPos.result.value.x,
                    y: cellMultiPos.result.value.y
                }});
                await sleep(400);

                const hoverMultiPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
                fs.writeFileSync(path.join(artifactDir, 'calendar_hover_3_expanded_multi_events.png'), Buffer.from(hoverMultiPng.data, 'base64'));
                console.log('Saved: calendar_hover_3_expanded_multi_events.png');
            }}

            // Move mouse outside calendar (to top banner)
            await sendCdp(ws, 'Input.dispatchMouseEvent', {{
                type: 'mouseMoved',
                x: 100,
                y: 10
            }});
            await sleep(350);

            const restoredPng = await sendCdp(ws, 'Page.captureScreenshot', {{ format: 'png' }});
            fs.writeFileSync(path.join(artifactDir, 'calendar_hover_4_restored_normal.png'), Buffer.from(restoredPng.data, 'base64'));
            console.log('Saved: calendar_hover_4_restored_normal.png');

            ws.close();
        }} finally {{
            chrome.kill();
        }}
    }}

    run().catch(e => {{ console.error(e); process.exit(1); }});
    """

    res = subprocess.run(["node", "-e", node_script], text=True)
    server.shutdown()
    return res.returncode

if __name__ == "__main__":
    sys.exit(main())
