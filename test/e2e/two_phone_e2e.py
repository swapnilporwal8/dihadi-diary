"""End-to-end test: two phones against one running server (python3 + Playwright + Chrome).

  DATA_DIR=/tmp/dd-e2e PORT=3111 node server.js &
  python3 test/e2e/two_phone_e2e.py http://localhost:3111/ [chrome-path]

Every check prints PASS or FAIL; the exit code is the number of failures.
Speech is not simulated: notes are typed into the same box the microphone fills.
"""
import sys, json, re, time
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3111/'
CHROME = sys.argv[2] if len(sys.argv) > 2 else None
results = []
def check(name, ok, info=''):
    results.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + (('  [' + str(info)[:300] + ']') if info and not ok else ''))

def wait_for(pg, js, timeout=9000):
    end = time.time() + timeout / 1000
    while time.time() < end:
        if pg.evaluate(js): return True
        pg.wait_for_timeout(250)
    return False

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch(args=['--no-sandbox'])
    phones = []
    def phone(width=390, height=844):
        ctx = b.new_context(viewport={'width': width, 'height': height}, is_mobile=width < 800, has_touch=width < 800)
        pg = ctx.new_page(); pg.errs = []
        pg.on('console', lambda m: pg.errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: pg.errs.append('pageerror: ' + str(e)))
        pg.goto(URL); pg.ctx = ctx; phones.append(pg)
        return pg
    synced = "document.querySelector('#sync')?.classList.contains('synced')"
    no_overflow = "document.documentElement.scrollWidth <= window.innerWidth + 1"

    # 1. both phones load and reach the shared book
    A = phone(); B = phone()
    check('phone A syncs with the server', wait_for(A, synced))
    check('phone B syncs with the server', wait_for(B, synced))
    check('role page fits a 390 px phone', A.evaluate(no_overflow))

    # 2. worker writes the day's note, hears the read-back, says yes
    A.click('[data-action=login][data-key=w]'); A.click('[data-action=fillSample][data-key=w2]')
    check('worker Mohan signs in', wait_for(A, "!!document.querySelector('#say')"))
    before = A.evaluate("document.querySelectorAll('#w [data-action=entry]').length")
    A.fill('#say', 'आज पप्पू के साथ लोडिंग किया 700 तय था 300 मिले'); A.press('#say', 'Enter')
    check('read-back asks for confirmation', wait_for(A, "!!document.querySelector('#w [data-action=answer]')"))
    readback = A.evaluate("[...document.querySelectorAll('#w [data-action=speak]')].map(b=>b.dataset.key).join(' | ')")
    check('read-back has contractor, 700 agreed, 300 paid, 400 due', all(x in readback for x in ['पप्पू', '700 तय', '300 मिले', '400 बाकी']), readback)
    A.click('#w [data-action=answer][data-key="हाँ"]')
    check('entry saved on the worker phone', wait_for(A, f"document.querySelectorAll('#w [data-action=entry]').length === {before + 1}"))
    check('worker phone pushes to the server', wait_for(A, synced))
    entry_id = A.evaluate("document.querySelector('#w [data-action=entry]').dataset.key.slice(1)")

    # 3. contractor sees it on the other phone and confirms
    B.click('[data-action=login][data-key=c]'); B.click('[data-action=fillSample][data-key=c1]')
    check('contractor Pappu signs in', wait_for(B, "!!document.querySelector('[data-action=tab][data-key=cinbox]')"))
    B.click('[data-action=tab][data-key=cinbox]')
    check('new entry reaches the contractor inbox', wait_for(B, f"!!document.querySelector('#c [data-action=approve][data-key=\"{entry_id}\"]')"))
    B.click(f'#c [data-action=approve][data-key="{entry_id}"]')
    B.wait_for_timeout(600)
    # an approval may ask for a spoken or tapped yes in a sheet
    if B.evaluate("document.querySelector('#sheet')?.open"):
        btns = B.evaluate("[...document.querySelectorAll('#sheet [data-action]')].map(b=>b.dataset.action+':'+b.dataset.key)")
        for sel in ['#sheet [data-action=confirmApprove]', '#sheet [data-action=approveYes]', '#sheet button.primary']:
            if B.query_selector(sel): B.click(sel); break
        print('     approval sheet buttons:', btns)
    check('approval leaves the inbox', wait_for(B, f"!document.querySelector('#c [data-action=approve][data-key=\"{entry_id}\"]')"))
    check('contractor phone pushes to the server', wait_for(B, synced))
    check('contractor home fits a 390 px phone', B.evaluate(no_overflow))

    # 4. worker phone shows the green stamp without a reload
    check('worker phone shows the entry as confirmed', wait_for(A, f"(document.querySelector('#w [data-action=entry][data-key=\"w{entry_id}\"]')?.textContent||'').includes('पक्की')", 10000))

    # 4b. work agreement: worker proposes to Raju by phone number, rate typed in Hindi words, signs; Raju accepts on his phone
    A.click('[data-action=tab][data-key=wagreements]'); A.evaluate("document.querySelector('#w [data-action=add]').click()"); A.wait_for_timeout(400)
    A.fill('#identifier', '9822233344'); A.fill('#rate', 'छह सौ'); A.select_option('#cycle', index=1); A.fill('#site', 'द्वारका सेक्टर 21')
    A.evaluate("document.querySelector('#sheet [data-action=preview]').click()")
    check('agreement is read back with rate, hours and weekly pay', wait_for(A, "[...document.querySelectorAll('#sheet [data-action=speak]')].some(b=>/600 रुपये.*8 घंटे.*शनिवार/.test(b.dataset.key))"))
    check('minimum-wage warning shows for Rs 600 in Delhi', 'तय रेट कम है' in A.evaluate("document.querySelector('#sheet').innerText"))
    A.evaluate("document.querySelector('#sheet [data-action=tapSign]').click()")
    check('signed agreement is sent', wait_for(A, "[...document.querySelectorAll('#w [data-action=agreement]')].some(b=>b.textContent.includes('राजू'))"))
    wait_for(A, synced)
    R = phone(); wait_for(R, synced)
    R.click('[data-action=login][data-key=c]'); R.click('[data-action=fillSample][data-key=c2]'); R.wait_for_timeout(400)
    R.click('[data-action=tab][data-key=cagreements]')
    check('agreement request reaches Raju', wait_for(R, "[...document.querySelectorAll('#c [data-action=agreement]')].some(b=>b.textContent.includes('मोहन'))"))
    R.evaluate("[...document.querySelectorAll('#c [data-action=agreement]')].find(b=>b.textContent.includes('मोहन')).click()")
    wait_for(R, "!!document.querySelector('#sheet [data-action=tapSign]')")
    R.evaluate("document.querySelector('#sheet [data-action=tapSign]').click()")
    wait_for(R, synced)
    A.click('[data-action=tab][data-key=wagreements]')
    check('worker phone shows the agreement as active', wait_for(A, "[...document.querySelectorAll('#w [data-action=agreement]')].some(b=>b.textContent.includes('राजू')&&b.textContent.includes('पक्का'))", 10000))
    A.click('[data-action=tab][data-key=wdiary]')

    # 5. offline on the worker phone, then back online
    A.ctx.set_offline(True)
    A.fill('#say', 'आज पप्पू के साथ लोडिंग किया 700 तय था 700 मिले'); A.press('#say', 'Enter')
    wait_for(A, "!!document.querySelector('#w [data-action=answer]')"); A.click('#w [data-action=answer][data-key="हाँ"]')
    check('offline: status says offline', wait_for(A, "['offline','saving'].some(c=>document.querySelector('#sync')?.classList.contains(c))"))
    A.ctx.set_offline(False); A.evaluate("window.dispatchEvent(new Event('online'))")
    check('back online: worker phone syncs again', wait_for(A, synced, 12000))
    B.click('[data-action=tab][data-key=cinbox]')
    check('offline entry reaches the contractor after reconnect', wait_for(B, "[...document.querySelectorAll('#c [data-action=speak]')].some(b=>b.dataset.key.includes('700 मिले'))", 12000))

    # 6. a reload keeps everything (data comes back from the server)
    B.reload(); check('contractor phone re-syncs after reload', wait_for(B, synced))

    # 7. forgotten PIN on a third phone: wrong code refused, right code works, new PIN signs in
    C = phone(); wait_for(C, synced)
    C.click('[data-action=login][data-key=w]'); C.click('[data-action=forgotPin]')
    C.fill('#fgPhone', '9876543210'); C.fill('#fgCode', 'ZZZZ99'); C.fill('#fgPin', '4321'); C.press('#fgPin', 'Enter')
    check('forgot PIN: wrong account code is refused', wait_for(C, "(document.querySelector('#sheet .error')?.textContent||'').length>0"), C.evaluate("document.querySelector('#sheet .error')?.textContent"))
    C.fill('#fgCode', 'rmsh27'); C.fill('#fgPin', '4321'); C.press('#fgPin', 'Enter')
    check('forgot PIN: right code resets and signs in', wait_for(C, "!!document.querySelector('#say')"))
    wait_for(C, synced)
    D = phone(); wait_for(D, synced)
    D.click('[data-action=login][data-key=w]'); D.fill('#number', '9876543210'); D.fill('#pin', '1234'); D.press('#pin', 'Enter')
    check('old PIN no longer works on another phone', wait_for(D, "(document.querySelector('#loginForm .error')?.textContent||'').length>0"))
    D.fill('#number', '9876543210'); D.fill('#pin', '4321'); D.press('#pin', 'Enter')
    check('new PIN works on another phone', wait_for(D, "!!document.querySelector('#say')"))

    # 8. markup in a name is shown as text, never run
    E = phone(); wait_for(E, synced)
    E.click('[data-action=login][data-key=w]'); E.click('[data-action=signup][data-key=w]')
    payload = '<img src=x onerror="window.__xss=1">'
    E.fill('#person', payload); E.fill('#area', '<script>window.__xss=2</script>'); E.fill('#number', '9811100011'); E.fill('#pin', '2468'); E.press('#pin', 'Enter')
    wait_for(E, "!!document.querySelector('#say') || document.querySelector('#sheet')?.open")
    E.wait_for_timeout(800)
    check('sign-up with markup in the name works', E.evaluate("!!document.querySelector('#say')"))
    check('markup in the name is not executed', E.evaluate("window.__xss===undefined"))
    check('no element was injected from the name', E.evaluate("!document.querySelector('img[src=\"x\"], #w script')"))
    print('     name as shown:', E.evaluate("document.querySelector('#w [data-action=profile]')?.textContent"))

    # 9. the built-in System check passes in shared mode
    A.evaluate("document.querySelector('[data-action=test]').click()"); A.wait_for_timeout(1500)
    title = A.evaluate("document.querySelector('#sheet h2.good, #sheet h2.bad')?.textContent || ''")
    m = re.search(r'(\d+)\s*/\s*(\d+)', title)
    check('System check: all logic checks pass', m and m.group(1) == m.group(2), title)

    # 10. wider screens
    W = phone(1280, 800); wait_for(W, synced)
    check('role page fits a 1280 px screen', W.evaluate(no_overflow))
    S = phone(360, 740); wait_for(S, synced)
    S.click('[data-action=login][data-key=w]'); S.click('[data-action=fillSample][data-key=w1]'); S.wait_for_timeout(500)
    check('worker home fits a 360 px phone', S.evaluate(no_overflow))

    for i, pg in enumerate(phones):
        # Chrome logs its own ERR_INTERNET_DISCONNECTED for fetches made during the deliberate offline step
        errs = [e for e in pg.errs if 'ERR_INTERNET_DISCONNECTED' not in e]
        check(f'phone {i+1}: no console errors', not errs, errs)
    b.close()

fails = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(fails)} / {len(results)} checks passed')
sys.exit(len(fails))
