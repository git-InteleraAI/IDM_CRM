import os
import sys
import time
import subprocess
import http.server
import socketserver
import threading
import json

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
ARTIFACT_DIR = r"C:\Users\Manu Mansoor\.gemini\antigravity\brain\2e601e6b-1a7b-4e7f-aca2-2ba38db8b7fe"
DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../frontend/dist"))

PORT = 51730

class SpaHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST_DIR, **kwargs)

    def do_GET(self):
        # Serve index.html for SPA routes like /calendar-preview
        path = self.translate_path(self.path)
        if not os.path.exists(path) or os.path.isdir(path):
            self.path = "/index.html"
        return super().do_GET()

def start_server():
    server = socketserver.TCPServer(("127.0.0.1", PORT), SpaHandler)
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()
    return server

def capture_screenshot(url, width, height, output_path):
    cmd = [
        CHROME_PATH,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--hide-scrollbars",
        f"--window-size={width},{height}",
        f"--screenshot={output_path}",
        url,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    exists = os.path.exists(output_path)
    size = os.path.getsize(output_path) if exists else 0
    return exists, size

def main():
    print(f"Starting SPA server at port {PORT} serving {DIST_DIR}...")
    server = start_server()
    time.sleep(1)

    os.makedirs(ARTIFACT_DIR, exist_ok=True)

    test_matrix = [
        # 1. 1920x1080 Desktop - November 2026
        {"name": "calendar_nov2026_1920x1080.png", "width": 1920, "height": 1080, "month": 10, "year": 2026, "label": "November 2026 (5 rows) @ 1920x1080"},
        # 2. 1600x900 Laptop - November 2026
        {"name": "calendar_nov2026_1600x900.png", "width": 1600, "height": 900, "month": 10, "year": 2026, "label": "November 2026 (5 rows) @ 1600x900"},
        # 3. 1366x768 Laptop - November 2026
        {"name": "calendar_nov2026_1366x768.png", "width": 1366, "height": 768, "month": 10, "year": 2026, "label": "November 2026 (5 rows) @ 1366x768"},
        # 4. 1280x720 Laptop - November 2026
        {"name": "calendar_nov2026_1280x720.png", "width": 1280, "height": 720, "month": 10, "year": 2026, "label": "November 2026 (5 rows) @ 1280x720"},
        # 5. 1366x768 Laptop - December 2026
        {"name": "calendar_dec2026_1366x768.png", "width": 1366, "height": 768, "month": 11, "year": 2026, "label": "December 2026 (5 rows) @ 1366x768"},
        # 6. 1366x768 Laptop - August 2026 (6 ROWS!)
        {"name": "calendar_aug2026_1366x768_6rows.png", "width": 1366, "height": 768, "month": 7, "year": 2026, "label": "August 2026 (6 rows!) @ 1366x768"},
        # 7. 1280x720 Laptop - August 2026 (6 ROWS!)
        {"name": "calendar_aug2026_1280x720_6rows.png", "width": 1280, "height": 720, "month": 7, "year": 2026, "label": "August 2026 (6 rows!) @ 1280x720"},
        # 8. 1024x768 Tablet - November 2026
        {"name": "calendar_nov2026_1024x768_tablet.png", "width": 1024, "height": 768, "month": 10, "year": 2026, "label": "November 2026 @ 1024x768 Tablet"},
        # 9. 390x844 Mobile - November 2026
        {"name": "calendar_nov2026_390x844_mobile.png", "width": 390, "height": 844, "month": 10, "year": 2026, "label": "November 2026 @ 390x844 Mobile"},
    ]

    results = []
    for item in test_matrix:
        url = f"http://127.0.0.1:{PORT}/calendar-preview?month={item['month']}&year={item['year']}"
        out_path = os.path.join(ARTIFACT_DIR, item["name"])
        print(f"Capturing: {item['label']} ({item['width']}x{item['height']})...")
        ok, sz = capture_screenshot(url, item["width"], item["height"], out_path)
        print(f"  -> Generated: {ok}, Size: {sz} bytes, Path: {out_path}")
        results.append({"name": item["name"], "label": item["label"], "ok": ok, "size": sz, "path": out_path})

    all_ok = all(r["ok"] and r["size"] > 10000 for r in results)
    print("\nSummary of capture runs:")
    for r in results:
        status = "PASSED" if r["ok"] and r["size"] > 10000 else "FAILED"
        print(f"[{status}] {r['label']}: {r['size']} bytes -> {r['path']}")

    print(f"\nFinal Result: {'ALL PASSED' if all_ok else 'SOME FAILED'}")
    server.shutdown()
    return 0 if all_ok else 1

if __name__ == "__main__":
    sys.exit(main())
