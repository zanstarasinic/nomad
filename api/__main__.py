"""Start NOMAD on BIND_HOST:PORT (default http://127.0.0.1:8000).  python -m api"""
import uvicorn

from core import config

if __name__ == "__main__":
    uvicorn.run("api.main:app", host=config.LISTEN_HOST, port=config.PORT, proxy_headers=False)
