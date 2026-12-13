"""Run on throwaway localhost data only. The static test uses a fresh context."""
import sys, pathlib, re, time, tempfile
from playwright.sync_api import sync_playwright
url=pathlib.Path('docs/index.html').resolve().as_uri()+'?en=1'
passed=[]; failures=[]; errors=[]; actions=set()
def check(title,val):
    print('PASS' if val else 'FAIL',title,flush=True)
    (passed if val else failures).append(title)
def find(p,a,k=None):
    return p.locator(('#sheet ' if p.locator('#sheet[open]').count() else '')+'[data-action="'+a+'"]'+('' if k is None else '[data-key="'+k+'"]')+':visible').first
def click(p,a,k=None):
    find(p,a,k).click(timeout=3500); actions.add(a)
def dialog(p): return p.locator('#sheet').inner_text()
def body(p): return p.locator('body').inner_text()
def layout(p,title):
    check(title,p.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1 && (!document.querySelector('#sheet').open || document.querySelector('#sheet').scrollWidth<=document.querySelector('#sheet').clientWidth+1)"))
def download(p,title):
    with p.expect_download(timeout=8500) as d: click(p,'pdfSave')
    data=pathlib.Path(d.value.path()).read_bytes()
    check(title+' • '+str(len(data))+' bytes',data.startswith(b'%PDF-') and b'%%EOF' in data[-100:])
def page(b,target,width=390):
    p=b.new_page(viewport={'width':width,'height':810});p.set_default_timeout(4500)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(target);return p
def run(b):
    p=page(b,url,360)
    check('Admin entry point',find(p,'admin').count()>0)
    click(p,'menu'); check('Menu version matches title',p.title().split()[2] in dialog(p));click(p,'close')
    click(p,'lang');check('Hindi landing','आप कौन' in body(p));click(p,'lang')
    click(p,'menu');click(p,'sound');click(p,'menu');click(p,'helpCenter');p.fill('#helpSearch','PIN');check('FAQ search',p.locator('#helpResults details').count()>0)
    click(p,'helpFilter','worker');click(p,'technicalOverview');check('Technical overview',len(dialog(p))>125);click(p,'close')
    click(p,'guide');check('Demo guide',len(dialog(p))>110);click(p,'close')
    for width in [320,360,390,768,1280]:
        p.set_viewport_size({'width':width,'height':810});layout(p,f'Landing fits {width}px')
    click(p,'duo');check('Dual demo, worker and contractor panels',p.locator('article:visible').count()==2)
    click(p,'tab','wcases');click(p,'openCase');click(p,'startClaim')
    p.fill('#claimText','   ');click(p,'casePreview');check('Blank complaint blocked',bool(p.inner_text('#sheet .error')))
    p.fill('#claimText','QA unpaid shift');click(p,'casePreview');click(p,'caseEdit')
    check('Complaint survives back',p.input_value('#claimText')=='QA unpaid shift')
    click(p,'casePreview');click(p,'caseCommit')
    check('Complaint saved against ₹500 shift','QA unpaid shift' in dialog(p) and '₹500' in dialog(p))
    click(p,'caseFile');download(p,'Complaint PDF');click(p,'openCase')
    click(p,'remind');click(p,'tab','cinbox');check('Contractor reminder in inbox',find(p,'seen').count()>0)
    if find(p,'seen').count():click(p,'seen')
    click(p,'tab','ccases')
    def case(role):
        p.locator('#'+role+' [data-action=openCase][data-key*="|w2|"]').first.click()
    case('c');check('Contractor sees the complaint','QA unpaid shift' in dialog(p))
    click(p,'propose');p.fill('#offerAmount','501');click(p,'casePreview');check('Offer above due blocked',bool(p.inner_text('#sheet .error')))
    p.fill('#offerAmount','500');click(p,'offerDay','1');click(p,'casePreview');click(p,'caseCommit')
    check('Proposal leaves ₹500 due','₹500 due' in dialog(p));click(p,'close')
    case('w');click(p,'caseRoute',find(p,'caseRoute').get_attribute('data-key').replace('acceptPlan','rejectPlan'));click(p,'caseCommit')
    check('Decline recorded','Declined' in dialog(p));click(p,'close')
    case('c');click(p,'propose');click(p,'casePreview');click(p,'caseCommit');click(p,'close')
    case('w');click(p,'caseRoute');click(p,'caseCommit');check('Accept plan without settlement','Awaiting payment' in dialog(p) and '₹500' in dialog(p))
    for n,expected in [('200','Part paid'),('300','Resolved')]:
        click(p,'receipt')
        for val in ['0','501','-10','1.5','1,2']:
            p.fill('#received',val);click(p,'reviewPayment')
            check('Block invalid receipt '+val+' before '+n,find(p,'paySave').count()==0)
            if find(p,'paySave').count():click(p,'receipt')
        p.fill('#received',n);click(p,'reviewPayment');click(p,'paySave')
        check('Worker receipt '+n+' • '+expected,expected in dialog(p))
    check('Receipt removes payment action',not find(p,'receipt').count())
    click(p,'caseFile');download(p,'Final receipt PDF');click(p,'close')
    case('c');check('Contractor sees resolved result','Resolved' in dialog(p));click(p,'close')
    click(p,'tab','cworkers');p.fill('#crewQuery','MHN38K');click(p,'person','w2')
    check('Crew search opens correct worker','Mohan' in dialog(p));click(p,'close')
    click(p,'pickState','on');click(p,'exampleCrew');check('Crew query has a result',len(body(p))>100)
    click(p,'tab','wdues');click(p,'letter');download(p,'Statement PDF');click(p,'close')
    click(p,'tab','wagreements');click(p,'agreement');download(p,'Agreement PDF');click(p,'close')
    click(p,'tab','wdiary');click(p,'history');click(p,'filter');check('History list opens',len(dialog(p))>70);click(p,'close')
    click(p,'manual');p.fill('#paid','10000');click(p,'manualReview');check('Manual overpayment rejected',bool(p.inner_text('#sheet .error')));click(p,'close')
    click(p,'profile','w');click(p,'editWorker');p.select_option('#work','masonry');click(p,'saveProfile')
    if p.locator('#sheet[open]').count():click(p,'close')
    click(p,'profile','w');check('Trade edit saved','Masonry' in dialog(p));click(p,'signOut')
    p.reload();click(p,'login','w');click(p,'fillSample','w2');click(p,'tab','wcases')
    check('Resolved case survives reload','Resolved' in body(p))
    for width in [320,360,390,768,1280]:
        p.set_viewport_size({'width':width,'height':810});layout(p,f'Cases fit {width}px')
    check('No page exceptions',not errors);print('Page errors',errors)
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=sys.argv[-1])
        try:run(b)
        finally:
            print(len(passed),'passed;',len(failures),'failed;',len(actions),'distinct clicked actions',sorted(actions));b.close()
    sys.exit(bool(failures))
