"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/dwellring/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/dwellring/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target[0],n.failureSummary])),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        review=result.pop('review')
        for rule,target,reason in review:
            assert rule=='color-contrast' and target in ['#json','#slot','#who','#when','#impact','#prior','#after','#next','#prev'],(stage,target,reason)
            # Check opaque foreground/background contrast and stacking for
            # the dial and named arrow controls that axe cannot resolve.
            assert loc(target).evaluate("""e=>{
              const luminance=s=>{
                const v=s.match(/[0-9]+/g).map(Number).map(n=>n/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
                return .2126*v[0]+.7152*v[1]+.0722*v[2]
              }
              e.scrollIntoView({block:'center'})
              const r=e.getBoundingClientRect(),style=getComputedStyle(e)
              const bg=style.backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(e.parentElement).backgroundColor:style.backgroundColor
              const a=luminance(style.color), b=luminance(bg)
              return bg.startsWith('rgb(') && (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5 &&
                [.2,.5,.8].every(i=>[.3,.7].every(j=>document.elementFromPoint(r.left+i*r.width,r.top+j*r.height)===e))
            }"""),target
        result['contrastChecks']=len(review)
        assert not result['violations'],(width,stage,result)
        scans.append([stage,result])

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def shots(suffix):
        page.evaluate("window.scrollTo(0,0)")
        page.mouse.move(0,0)
        layout()
        page.screenshot(path=folder/f'{width}{suffix}.jpg',full_page=True,quality=82)

    page.goto(base,wait_until='networkidle')
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits
    def stats():
        return loc('#stats strong').all_text_contents()
    assert stats()==['64.6%','1790','200','4']
    assert '84 s' in loc('#tracks').inner_text()
    shots('')
    audit('default')
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'])
    raw=save('#save')
    assert raw==(ROOT/'example.json').read_bytes()
    loc('#toggle').press('Enter')
    assert loc('.hatch').count()==0
    loc('#slots button').nth(3).press('Space')
    assert '04' in loc('#slot').inner_text() and 'A / D' in loc('#owners').inner_text()
    loc('#pin').click()
    assert stats()[-1]=='2'
    loc('#pin').click()
    assert stats()[-1]=='4'
    loc('#next').click()
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','2','--csv'])
    loc('#rankInput').fill('5')
    loc('#go').click()
    assert loc('#rangeError').inner_text()
    loc('#rankInput').fill('2')
    loc('#rankInput').press('Enter')
    assert not loc('#rangeError').inner_text()
    loc('#prev').click()
    loc('#worst').click()
    loc('#lang').click()
    assert '失播' in loc('#explain').inner_text()
    shots('-zh')
    loc('#policy').select_option('0')
    assert loc('#csv').is_disabled()
    loc('#apply').click()
    assert stats()==['100.0%','1820','—','4']
    loc('#order').fill('AAA')
    loc('#check').press('Enter')
    assert loc('#bad').inner_text()
    loc('#order').fill('ABCADBCADCBAD')
    loc('#check').click()
    assert loc('#table>div').count()==3
    audit('normal')
    loc('#sample').select_option('2')
    assert stats()[0]=='0.0%'
    loc('#sample').select_option('1')
    assert stats()[-1]=='16'
    loc('#dwell').fill('0')
    loc('#apply').click()
    assert loc('#error').inner_text() and loc('#csv').is_disabled()
    loc('#edit').click()
    loc('#json').fill('{')
    loc('#use').click()
    assert 'JSON' in loc('#error').inner_text() and loc('#apply').is_disabled()
    invalid=json.loads(raw)
    invalid['pins']='A'*13
    loc('#json').fill(json.dumps(invalid))
    loc('#use').click()
    assert 'pin' in loc('#error').inner_text()
    loc('#json').fill(raw.decode())
    audit('editor')
    loc('#use').click()
    assert save('#save')==raw and stats()[-1]=='4'
    loc('#edit').click()
    stress=subprocess.check_output(['node','benchmark.mjs','242'])
    loc('#json').fill(stress.decode())
    loc('#use').click()
    assert loc('#slots button').count()==20
    layout()
    if width==320:
        loc('#edit').click()
        big=dict(slot=1,dwell=20,protect=True,pins='.'*18,messages=[
          dict(name=chr(65+i),plays=p,weight=1,seconds=1) for i,p in enumerate([3,3,2,2,2,2,2,2])])
        loc('#json').fill(json.dumps(big))
        loc('#use').click()
        assert stats()[-1]=='2778808032000'
        layout()
    page.reload(wait_until='networkidle')
    assert stats()==['64.6%','1790','200','4'] and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width,height=height,scans=scans,errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'dwellring'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
