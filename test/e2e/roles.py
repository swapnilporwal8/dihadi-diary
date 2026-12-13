"""Launch an isolated server and exercise four signed-in browser sessions. Pass the Chromium path."""
import json, os, pathlib, secrets, socket, subprocess, sys, tempfile, time, urllib.request
from audit import check, click, page, body, dialog, layout, find, errors, passed, failures, actions, download
from playwright.sync_api import sync_playwright, expect
pw1=secrets.token_urlsafe(18);pw2=secrets.token_urlsafe(18)
accounts={'Asha':pw1,'Neha':pw2}
def run(b,url):
    def new(width):
        p=page(b,url+'?en=1',width)
        p.on('console',lambda msg: errors.append(msg.text) if msg.type=='error' else None)
        pages.append(p)
        return p
    def wait(p,a,k=None):
        expect(p.locator('[data-action="'+a+'"]'+('' if k is None else '[data-key="'+k+'"]')+':visible').first).to_be_visible(timeout=9500)
    def signup(p,role,name,phone):
        click(p,'login',role);click(p,'signup',role)
        p.fill('#person',name);p.fill('#number',phone);p.fill('#pin','1234');p.press('#pin','Enter')
        wait(p,'add');click(p,'close')
        check(name+' signs up',name in body(p))
    def admin(p,name):
        click(p,'admin');p.fill('#adminName',name);p.fill('#adminPassword',accounts[name]);p.press('#adminPassword','Enter')
        wait(p,'signOut');check(name+' admin session',name in body(p) and 'Complaint desk' in body(p))
    def act(p,action,text=None):
        btn=p.locator('#sheet [data-action=reviewAction][data-key^="'+action+'|"]')
        expect(btn).to_be_visible(timeout=10000);btn.click();actions.add('reviewAction')
        if text:p.fill('#reviewText',text)
        click(p,'reviewSave');expect(p.locator('#sheet [data-action=reviewSave]')).to_have_count(0)
    def sync(p):expect(p.locator('#sync')).to_have_class('sync synced',timeout=9000)
    def state(p,text):expect(p.locator('#sheet')).to_contain_text(text,timeout=10000)
    W,C,A,N=[new(i) for i in [360,390,1280,320]]
    signup(W,'w','Mohan','9000001111');signup(C,'c','Pappu','9000001112')
    admin(A,'Asha');admin(N,'Neha')
    check('Empty administrator queue','No complaints' in body(A))
    check('Single role per sign-in',not find(W,'duo').count() and not find(W,'otherRole').count())
    click(W,'tab','wagreements');click(W,'add');W.fill('#identifier','9000001112')
    W.fill('#site','QA Site');W.fill('#rate','सात सौ');click(W,'preview');wait(W,'tapSign')
    check('Linked party appears on review','Pappu' in dialog(W));click(W,'tapSign');wait(W,'agreement')
    click(C,'tab','cagreements');wait(C,'agreement');click(C,'agreement');click(C,'tapSign');wait(C,'pdfSave');click(C,'close')
    click(W,'tab','wdiary');wait(W,'shift');click(W,'shift');click(W,'commitShift');wait(W,'shift','end')
    check('Remote check-in and signed agreement','On site' in body(W) and 'Pappu' in body(W))
    click(C,'tab','cworkers');wait(C,'person')
    expect(C.locator('#crewResult')).to_contain_text('On site',timeout=9200)
    check('Contractor sees worker on site',True)
    click(W,'shift','end');click(W,'commitShift');wait(W,'wageManual');click(W,'wageManual')
    W.fill('#paid','200');click(W,'manualReview');wait(W,'answer','हाँ');click(W,'answer','हाँ');wait(W,'entry')
    check('Worker ledger shows ₹500 due','₹500' in body(W))
    click(C,'tab','cinbox');wait(C,'approve');click(C,'approve')
    expect(C.locator('#c [data-action=approve]')).to_have_count(0,timeout=8000)
    expect(W.locator('#w [data-action=entry]').first).to_contain_text('Confirmed',timeout=9000)
    check('Contractor approval synced',True)
    click(W,'tab','wcases');click(W,'openCase');click(W,'startClaim');W.fill('#claimText','Missing QA wages');click(W,'casePreview');click(W,'caseCommit')
    wait(W,'caseFile');check('Worker sees submitted complaint','Missing QA wages' in dialog(W))
    wait(A,'adminCase');wait(N,'adminCase');check('Both reviewers notified','unread' in body(A) and 'unread' in body(N))
    click(A,'adminCase');state(A,'Missing QA wages');act(A,'assign');state(A,'In review')
    state(W,'In review');check('Assignment visible to worker','Asha' in dialog(W))
    act(W,'escalate','Request second opinion');state(W,'Escalated')
    expect(N.locator('[data-action=adminCase]').first).to_contain_text('Escalated',timeout=9000)
    click(N,'adminCase');layout(N,'Admin escalation fits 320px');act(N,'assign');act(N,'recommend','Please confirm only when paid')
    state(W,'Awaiting worker confirmation')
    check('Recommendation leaves ₹500 due','₹500' in dialog(W))
    act(W,'reopen','No payment yet');state(W,'Reopened');state(A,'Reopened')
    check('Reopen visible to original reviewer',True);act(A,'assign');act(A,'recommend','Payment arranged')
    state(W,'Payment arranged')
    click(C,'tab','ccases');wait(C,'openCase');click(C,'openCase');state(C,'Payment arranged')
    click(C,'propose');click(C,'offerDay','7');click(C,'casePreview');click(C,'caseCommit');state(C,'Offer made');state(W,'Offer made')
    click(W,'caseRoute');click(W,'caseCommit');state(W,'Awaiting payment')
    for amount,stage in [('200','Part paid'),('300','Resolved')]:
        click(W,'receipt');W.fill('#received',amount);click(W,'reviewPayment');click(W,'paySave')
        for p in [W,C,A,N]:state(p,stage if p in [W,C] else ('Paid in full' if amount=='300' else '₹300'))
        check('All four sessions see '+stage,True)
    click(W,'caseFile');download(W,'Scoped settlement PDF');click(W,'close')
    click(A,'close');click(A,'alerts');check('Administrator sees final receipt','Worker confirmed full payment' in dialog(A))
    click(A,'markRead');expect(A.locator('#sheet [data-action=markRead]')).to_have_count(0)
    click(A,'close');click(A,'signOut');admin(A,'Asha');check('Read state survives sign-out','Up to date' in body(A))
    click(W,'profile','w');click(W,'signOut');click(W,'login','w');W.fill('#number','9000001111');W.fill('#pin','1234');W.press('#pin','Enter');wait(W,'alerts');click(W,'alerts')
    check('Worker sees signed-out updates in notification history','Resolution proposed' in dialog(W) and 'Case assigned' in dialog(W))
    click(W,'close');click(W,'tab','wcases');check('Case remains closed after sign-in','Resolved' in body(W))
    for p,title in zip([W,C,A,N],['Worker','Contractor','Admin desktop','Admin mobile']):layout(p,title+' viewport')
    check('No page or console errors',not errors)
pages=[]
with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    url=f'http://127.0.0.1:{port}/'
    app=subprocess.Popen(['node','server.js'],env={**os.environ,'DATA_DIR':folder,'PORT':str(port),'DIARY_ADMINS':json.dumps(accounts),'DEMO_SHARED':'0'})
    try:
        for i in range(100):
            try:urllib.request.urlopen(url+'health',timeout=1).close();break
            except OSError:time.sleep(.05)
        b=pw.chromium.launch(executable_path=sys.argv[1])
        try:run(b,url)
        except Exception:
            for p in pages:print('At failure',body(p)[-380:])
            raise
        finally:
            print('Page errors',errors);print(len(passed),'passed;',len(failures),'failed;',len(actions),'actions',sorted(actions));b.close()
    finally:app.terminate();app.wait()
sys.exit(bool(failures))
