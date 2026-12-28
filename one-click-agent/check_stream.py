import json
import time
import urllib.request

URLS = {
    "PYTHON": "http://localhost:8000/chat/stream",
    "NODE": "http://localhost:3000/api/agent/chat/stream",
}

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

for name, url in URLS.items():
    print("---", name, "---")
    body = json.dumps({"message": "test"}).encode("utf-8")
    request = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json"}, method="POST"
    )
    start = time.time()
    try:
        with opener.open(request, timeout=30) as response:
            for line in response:
                part = json.loads(line)
                print(f"{time.time() - start:.2f}s", part["type"])
    except Exception as e:
        print("ERROR:", e)