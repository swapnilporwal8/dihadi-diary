"""Synthetic transcripts test the speech callbacks. These are not real mic or audio tests."""
import json
from audit import *
from playwright.sync_api import expect
def test_all(b):
    p=b.new_page(viewport={'width':1280,'height':880})
    p.set_default_timeout(3500)
    p.add_init_script("""window.recognized=[];window.heard=[];window.print=()=>window.printCount=(window.printCount||0)+1;
    window.SpeechRecognition=class {
      start(){
        let t=window.recognized.shift();
        setTimeout(()=>{
          if(this.stopped)return;
          if(t==='DENIED')return this.onerror({error:'not-allowed'});
          if(!t)return this.onend();
          const result=[{transcript:t}];result.isFinal=true;this.onresult({results:[result]});
        },15);
      }
      abort(){this.stopped=true}
    };
    Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel(){},speak(u){window.heard.push(u.text);setTimeout(()=>u.onend?.(),5)}}});
    window.SpeechSynthesisUtterance=class {constructor(t){this.text=t}};""")
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url)
    def say(a,t,k=None):
        p.evaluate('t=>window.recognized.push(t)',t);click(p,a,k)
        p.wait_for_function('!window.recognized.length && !document.querySelector("#voiceStatus")')
    def close():
        if p.locator('#sheet[open]').count():click(p,'close')
    def home(role,key):
        click(p,'login',role);click(p,'fillSample',key)
    def metric(label,ok):check(label,ok)
    def show(a,k=None):return bool(find(p,a,k).count())
    try:
        click(p,'speak');metric('Readback calls the speech adapter',p.evaluate('heard.length>0'))
        click(p,'menu');click(p,'test');say('voiceTest','DENIED')
        metric('Mic denied produces a visible fallback',bool(p.inner_text('#sheet .error')))
        say('voiceTest','QA check');metric('Voice diagnostic receives transcript','QA check' in dialog(p));close()
        click(p,'helpCenter');click(p,'helpLanguage','hi');click(p,'helpLanguage','en')
        p.locator('#helpResults summary').first.click();click(p,'helpRead')
        metric('FAQ readback invoked',p.evaluate('heard.length>1'));close()
        say('roleMic','मैं मज़दूर हूँ');metric('Voice selects worker','Worker sign-in' in body(p))
        say('field','9876543210','number|digits');metric('Spoken digits fill phone',p.input_value('#number')=='9876543210')
        click(p,'signup','w');say('speakTrade','प्लंबिंग');metric('Spoken trade selected',p.input_value('#work')=='plumbing')
        click(p,'home');home('w','w2');click(p,'profile','w');click(p,'otherRole','c');click(p,'return')
        metric('Other-role form returns to worker',show('manual'))
        click(p,'profile','w');click(p,'code');metric('Link code displayed','MHN38K' in dialog(p));close()
        click(p,'profile','w');click(p,'editWorker');click(p,'removePhoto');click(p,'saveProfile')
        click(p,'profile','w');click(p,'relogin');metric('Switch account returns to login',show('fillSample','w1'))
        click(p,'fillSample','w2');click(p,'helpCenter');click(p,'support')
        metric('Helplines rendered without making calls',p.locator('#sheet a[href^="tel:"]').count()>=3)
        click(p,'siteContact');p.fill('#sitePhone','123');click(p,'saveContact');metric('Invalid contact refused',bool(p.inner_text('#sheet .error')))
        p.fill('#sitePhone','9000000123');p.fill('#siteName','QA Client');click(p,'saveContact')
        metric('Site contact stored locally','QA Client' in dialog(p));click(p,'siteContact');click(p,'clearContact')
        metric('Site contact removed','QA Client' not in dialog(p));click(p,'openCases')
        click(p,'sound')
        say('voiceCases','पहली');say('caseCommand','शिकायत');p.fill('#claimText','Spoken review test');click(p,'casePreview')
        say('caseVoice','नहीं');metric('Voice decline leaves complaint unsubmitted',show('caseCommit'))
        say('caseVoice','हाँ');metric('Voice confirmation records one claim',show('caseFile'))
        click(p,'letter');click(p,'print');metric('Print calls the browser print adapter once',p.evaluate('window.printCount===1'));close()
        click(p,'sync')
        with p.expect_download() as d:click(p,'export')
        exported=json.loads(pathlib.Path(d.value.path()).read_text())
        metric('Ledger JSON excludes credentials and photos',all(not set(u)&{'photo','pin','tries'} for u in exported['users'].values()));close()
        click(p,'profile','w');click(p,'signOut');click(p,'duo');click(p,'side','c');click(p,'tab','ccases')
        click(p,'openCase');click(p,'propose');click(p,'casePreview');click(p,'caseCommit');close()
        click(p,'side','w');click(p,'tab','wcases');click(p,'openCase');say('caseCommand','मंज़ूर नहीं')
        metric('Decline phrase opens explicit confirmation','Decline this plan' in dialog(p));click(p,'caseCommit')
        click(p,'receipt');say('field','कल 500 मिलेंगे','received|num')
        metric('Future promise refused as a receipt',p.input_value('#received')=='')
        p.fill('#received','100');click(p,'reviewPayment');say('payVoice','हाँ');metric('Voice receipt reduces due to ₹400','₹400 due' in dialog(p));close()
        click(p,'side','both');metric('Both desktop panes restored',p.locator('article:visible').count()==2)
        click(p,'side','c');click(p,'tab','cworkers')
        click(p,'focusTrade');click(p,'clearCrew');click(p,'readCrew');say('askCrew','आज कौन काम पर है')
        metric('Voice crew query filters list',p.locator('.crewRow:visible').count()>0)
        click(p,'clearCrew');p.select_option('#crew_sector','construction');p.select_option('#crew_work','loading')
        metric('Sector and trade filters select Mohan',p.locator('.crewRow:visible').count()==1 and 'Mohan' in p.inner_text('#crewResult'))
        click(p,'clearCrew');click(p,'person','w2');click(p,'historyC','w2');metric('Worker-specific history visible','Mohan' in dialog(p) or 'Pappu' in dialog(p));close()
        click(p,'help');click(p,'guideCrew');click(p,'tab','cinbox')
        say('respond','नहीं');p.fill('#reason','QA disagreement');click(p,'saveDispute')
        metric('Contractor dispute saved',not show('saveDispute'))
        click(p,'dispute');click(p,'saveDispute');say('queueSpeak','हाँ सही है')
        metric('Queue reply updates inbox',p.locator('#c [data-action=approve]').count()==0)
        click(p,'side','w');click(p,'tab','wdiary');click(p,'noteBalance');click(p,'example');click(p,'cancel')
        click(p,'manual');click(p,'pickJob');metric('Pick linked job prefills rate',p.input_value('#agreed')=='700');close()
        say('mic','आज पप्पू के साथ लोडिंग किया 700 तय था 300 मिले');metric('Voice note requires confirmation',show('answer','हाँ'));click(p,'cancel')
        p.fill('#say','आज पप्पू के साथ लोडिंग किया 700 तय था 300 मिले')
        if show('sendNote'):click(p,'sendNote')
        else:p.press('#say','Enter')
        click(p,'cancel');click(p,'entry');metric('Entry details contain paid and due','Paid' in dialog(p) and 'Due' in dialog(p));close()
        click(p,'tab','wagreements');click(p,'add');p.fill('#identifier','RAJU17');p.fill('#rate','750');p.fill('#site','Test site');say('cycleMic','weekly')
        metric('Spoken weekly pay selected',p.input_value('#cycle')=='weekly')
        click(p,'preview');click(p,'editTerms');metric('Editing keeps draft terms',p.input_value('#site')=='Test site');click(p,'preview')
        say('voiceSign','हाँ मैं सहमत हूँ');metric('Simulated signature sends request',not show('tapSign'))
        click(p,'side','c');click(p,'tab','cagreements');click(p,'agreement');click(p,'decline')
        metric('Contractor declined pending terms',not show('decline'))
        click(p,'side','w');click(p,'tab','wdiary');click(p,'shift');say('sayShift','हाँ');metric('Worker voice check-in confirmed',show('shift','end'))
        click(p,'shift');click(p,'commitShift');say('wageVoice','300');click(p,'checkPay');metric('Shift pay enters review',show('answer','हाँ'));click(p,'cancel')
        click(p,'menu');click(p,'reset');click(p,'resetYes');metric('Reset restores only this isolated demo',show('duo'))
        click(p,'admin');click(p,'pickAdmin','admin:Neha');metric('Static admin demo opens','Complaint desk' in body(p));click(p,'signOut')
        home('w','w1');click(p,'tab','wcases');say('voiceCases','दूसरी');metric('Second shift selected by Hindi ordinal',show('startClaim'));close()
        click(p,'tab','wdiary');click(p,'shift');say('shiftName','राजू');metric('Voice resolves a multiple-site shift','Raju' in dialog(p));close()
        click(p,'shift');click(p,'pickShift');metric('Tap resolves a multiple-site shift',show('commitShift'));close()
        click(p,'help');click(p,'try');metric('Guided example reaches a workflow',bool(dialog(p)) or show('answer'))
        metric('No browser runtime exceptions',not errors)
    except Exception:
        print(body(p)[-650:]);raise
    finally:
        print('Page errors',errors)
        print(len(passed),'passed;',len(failures),'failed;',len(actions),'actions',sorted(actions))
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=sys.argv[-1])
    try:test_all(b)
    finally:b.close()
sys.exit(bool(failures))
