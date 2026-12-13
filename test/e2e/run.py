"""Run all UI checks against fresh synthetic data. No live URLs or pre-existing profiles."""
import os, pathlib, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[2]
if len(sys.argv)>1:chrome=sys.argv[1]
else:
    with sync_playwright() as pw:chrome=pw.chromium.executable_path
os.chdir(root)
for name in ['audit','controls','roles','two_phone_e2e','conflicts']:
    print('===',name,'===',flush=True)
    cmd=[sys.executable,'-u','test/e2e/'+name+'.py']
    if name in ['roles','audit','controls']:
        subprocess.run(cmd+[chrome],check=True);continue
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
        url=f'http://127.0.0.1:{port}/'
        app=subprocess.Popen(['node','server.js'],env={**os.environ,'DATA_DIR':folder,'PORT':str(port),'DEMO_SHARED':'1'})
        try:
            for i in range(100):
                try:urllib.request.urlopen(url+'health',timeout=1).close();break
                except OSError:time.sleep(.05)
            subprocess.run(cmd+[url,chrome],check=True)
        finally:app.terminate();app.wait()
