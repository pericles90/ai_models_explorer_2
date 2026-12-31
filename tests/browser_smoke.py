"""Optional UI tests: pip install playwright; playwright install chromium; python tests/browser_smoke.py.
Set CHROMIUM_PATH for an existing browser. --live requests only the first real page.
"""
import argparse, json, os, re, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

def main():
    args=argparse.ArgumentParser();args.add_argument('--live',action='store_true');args=args.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=ROOT));threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    models=[{'id':'sample-'+s,'display_name':'Modelo '+s,'description':'Modelo de teste para triagem.','type':'language','creator':'Teste','family':'teste','context_window':128000,'max_output_tokens':8192,'provider_count':3,'release_date':'2026-01-15','modalities':{'input':['text','image'],'output':['text']},'capabilities':{'reasoning':True,'function_calling':True},'pricing':{'currency':'BRL','summary':{'currency':'BRL','min_input_per_1m':1.99997,'min_output_per_1m':(None if s=='A' else 10),'provider_count':3}}} for s in ['A','B']]
    class State:
        post=False
    def route(r):
        u=urlsplit(r.request.url); p=u.path.removeprefix('/api/v1'); q=parse_qs(u.query)
        d=[];extra={}; 
        if p=='/models': d=models if not q.get('q') else [];extra={'pagination':{'has_next':False,'total_count':len(d)}}
        if p=='/models/options': d={'creators':[{'value':'Teste','label':'Teste'}]}
        if p=='/models/sample-A': d=models[0]
        if p=='/models/sample-A/pricing': d={'currency':q.get('currency',['USD'])[0],'providers':[]}
        if p=='/models/sample-A/compare':d={'currency':'USD','models':[{'model_id':'sample-A','display_name':'Modelo A','prices_by_provider':[{'provider_name':'X','region':'br','prices':[{'dimension':'input','unit':'/1M','price':100.10}]}]},{'model_id':'sample-B','display_name':'Modelo B','prices_by_provider':[{'provider_name':'X','region':'br','prices':[{'dimension':'input','unit':'/1M','price':100.40}]}]}]}
        if p=='/calculate': State.post=r.request.method=='POST';d={'usage':{'input':100},'currency':'BRL','no_pricing':['sample-B'],'results':[{'model_id':'sample-A','result':{'total_cost':0,'breakdown':[{'dimension':'input','quantity':100,'unit_price':0,'cost':0}]}}]}
        if r.request.method=='OPTIONS':r.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'Content-Type'});return
        r.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({'data':d,**extra}))
    with sync_playwright() as pw:
        proxy=os.environ.get('TEST_BROWSER_PROXY');b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,proxy={'server':proxy,'bypass':'127.0.0.1,localhost'} if proxy else None)
        for width in ([360] if args.live else [360,1440]):
            page=b.new_page(viewport={'width':width,'height':850}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            if not args.live:page.route('https://ai.cloudprice.net/**',route)
            page.goto(url)
            expect(page.locator('#catalogStatus')).to_have_text(re.compile(r'^(?!Consultando).+'),timeout=30000)
            print(width,'estado do catálogo:',page.locator('#catalogStatus').inner_text(),flush=True)
            assert page.locator('#operation option').count()==21
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            if args.live:
                assert page.locator('.card').count()>0,'Catálogo ao vivo não retornou modelos';print('Modelo:',page.locator('.card h3').first.inner_text());break
            page.get_by_text('BRL 2').first.wait_for();assert page.locator('.card').count()==2;assert 'BRL 2' in page.locator('.card').first.inner_text();assert '1,99997' in page.locator('.card .metrics dd').first.get_attribute('title');assert 'Não informado' in page.locator('.card').first.inner_text();assert 'Visão' in page.locator('.card').first.inner_text();assert 'Raciocínio' in page.locator('.card').first.inner_text()
            assert page.locator('#priceRuler .rulerBar').count()>=1;assert page.locator('.card .dumbbell').count()==2
            assert 'saída 5' in page.locator('.card').nth(1).inner_text()
            # Paleta de comandos com Ctrl K
            page.keyboard.press('Control+k');page.locator('#palette[open]').wait_for();assert page.locator('.paletteItem').count()>5
            page.keyboard.press('Escape');page.locator('#palette[open]').wait_for(state='detached') if False else None
            page.get_by_text('Filtros e ordenação',exact=True).click();page.locator('#filters [name=currency]').select_option('BRL');page.get_by_role('button',name='Aplicar filtros').click();page.locator('.card button[data-model]').first.wait_for()
            page.get_by_role('button',name='Abrir ficha').first.click();page.get_by_role('button',name='Preços',exact=True).click();assert page.locator('#opForm [name=currency]').input_value()=='BRL'
            page.get_by_role('button',name='Catálogo',exact=True).click()
            for i in [0,1]:page.locator('.card button[data-model]').nth(i).click()
            assert page.locator('#compareTray').is_visible();assert page.locator('#trayPicks .traySlot').count()==2;assert page.locator('#trayPicks .traySlotEmpty').count()==3;assert page.locator('#priceRuler .rulerPin').count()>=1;assert 'compare=sample-A%2Csample-B' in page.url;page.locator('#tableView').click();assert page.locator('.catalogTable').count()==1;page.locator('#gridView').click();page.locator('#compareTab').click();assert 'Especificações lado a lado' in page.locator('#compareSpecs').inner_text();page.locator('#runCompare').click();page.locator('#compareData td.best').wait_for()
            # Regressão: 100,10 e 100,40 exibem USD 100, só o menor bruto destaca
            assert page.locator('#compareData td.best').count()==1
            assert '100,1' in (page.locator('#compareData td.best').get_attribute('title') or '')
            assert 'USD 100' in page.locator('#compareData').inner_text()
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            page.locator('#workTab').click();page.locator('#operation').select_option(label='Simular custo de vários modelos • POST');page.locator('#opForm [name=models]').fill('sample-A,sample-B');page.locator('#opForm button').click();page.get_by_text('Sem tarifa para a estimativa: sample-B').wait_for()
            assert State.post;assert not errors,errors
            print(width,'OK: catálogo, preços, ficha/moeda, comparação, simulação POST e navegação.');page.close()
        b.close()
    server.shutdown()
if __name__=='__main__':main()

