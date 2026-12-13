"""Run with a fresh DEMO_SHARED=1 localhost server. Use synthetic offline receipts only."""
from audit import *
from playwright.sync_api import expect
assert sys.argv[1].startswith(('http://localhost:', 'http://127.0.0.1:'))
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=sys.argv[2])
    def desktop():
        p=page(b,sys.argv[1]+'?en=1',1280)
        expect(p.locator('#sync')).to_have_class('sync synced',timeout=10000)
        return p
    def login(p):
        click(p,'login','w');click(p,'fillSample','w2');click(p,'tab','wcases');click(p,'openCase')
    def receipt(p,amount):
        click(p,'receipt');p.fill('#received',str(amount));click(p,'reviewPayment');click(p,'paySave')
    try:
        x=desktop();y=desktop()
        click(x,'menu');click(x,'install');check('Install guidance when no PWA prompt is available','Home screen' in dialog(x));click(x,'close')
        click(x,'login','w');click(x,'forgotPin');check('Forgotten PIN form available in demo',bool(x.locator('#fgCode').count()));click(x,'close');click(x,'home')
        login(x);login(y)
        y.context.set_offline(True)
        receipt(y,100);receipt(x,200)
        expect(x.locator('#sync')).to_have_class('sync synced',timeout=9500)
        y.context.set_offline(False)
        expect(y.locator('#sync')).to_have_class('sync conflict',timeout=12000)
        if y.locator('#sheet[open]').count():click(y,'close')
        click(y,'sync');check('Concurrent receipts require manual review',find(y,'resolve').count()==1)
        with y.expect_download() as dl:click(y,'export')
        check('Unsynced record can be downloaded before discarding',pathlib.Path(dl.value.path()).stat().st_size>100)
        click(y,'resolve');click(y,'resolveYes')
        expect(y.locator('#sync')).to_have_class('sync synced',timeout=10000)
        check('Shared balance is ₹300, with no double application','₹300 due' in body(y))
        click(y,'sync');click(y,'retry');expect(y.locator('#sheet')).to_contain_text('Synced');click(y,'close')
        z=desktop();login(z)
        check('Fresh device confirms ₹300 outstanding','₹300' in dialog(z))
        check('No uncaught exceptions',not errors)
    finally:
        print(len(passed),'passed;',len(failures),'failed;',len(actions),'actions',sorted(actions));b.close()
sys.exit(bool(failures))
