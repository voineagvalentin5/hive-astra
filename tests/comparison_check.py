"""Serve the repository root first. Set BASE and CHROME to override defaults."""
import os
from playwright.sync_api import sync_playwright

base=os.environ.get('BASE','http://127.0.0.1:8941/')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'))
    page=browser.new_page(reduced_motion='reduce')
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    def local(route):
        url=route.request.url
        if url.startswith(base) and 'astra3d.min' not in url and '/data/' not in url:
            route.continue_()
        else:
            route.abort()
    page.route('**/*',local)
    page.goto(base)
    page.wait_for_function('Object.keys(AstraGlobe.textures).length===10')
    # The comparison is a 2D sphere render even when the WebGL orbit viewer is disabled.
    report=page.evaluate("""async () => {
      const app=HiveAstraApp,g=AstraGlobe, earth=g.textures.earth;
      const render=tex=>g.render(360,{tex,isolated:true,spin:.4,ambient:.26,light:[-.35,.3,.88]});
      const ref=render(earth),before=ref.toDataURL();
      if(ref===render(g.textures.mars)||ref.toDataURL()!==before)throw Error('Shared buffer');
      let count=0;
      for(const other of app.DATA.filter(b=>b.id!=='earth')){
        const texture=render(g.textures[other.id]).toDataURL();
        if(texture===before)throw Error('Duplicate source '+other.id);
        for(const reverse of [false,true]){
          app.selectBody(reverse?other.id:'earth');
          document.querySelector('#axCompare').click();
          const sel=document.querySelector('#axAgainst');
          sel.value=reverse?'earth':other.id;
          sel.dispatchEvent(new Event('change'));
          const pair=[...document.querySelectorAll('#axPair img')];
          await Promise.all(pair.map(img=>img.decode()));
          if(pair.length!==2||pair[+reverse].src!==before||pair[1-(+reverse)].src!==texture)throw Error('Mismatch '+other.id);
          count++;
          document.querySelector('#axDialog').close();
        }
      }
      return count;
    }""")
    assert report==18 and not errors,errors
    print('Passed',report,'Earth comparisons in both orders')
    browser.close()
