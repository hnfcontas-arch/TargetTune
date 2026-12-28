#!/usr/bin/env python3
"""Monta dist/TargetTune-Windows.zip a partir dos arquivos do app e desta pasta.
Uso: python3 windows/empacotar.py     versão em português
     python3 windows/empacotar.py en  versão em inglês (gerada antes por node ferramentas/ingles.js)"""
import sys, zipfile, pathlib, re
raiz = pathlib.Path(__file__).resolve().parent.parent
en = sys.argv[1:] == ['en']
fonte = raiz / 'en' if en else raiz
win = raiz / 'windows'
html = (fonte / 'index.html').read_text(encoding='utf-8')
versao = (re.search(r'\?v=([\d.]+)', html) or [None, 'dev'])[1]
dist = raiz / 'dist'; dist.mkdir(exist_ok=True)
saida = dist / f'TargetTune-Windows{"-English" if en else ""}-{versao}.zip'
pasta = 'TargetTune'
BOM = b'\xef\xbb\xbf'  # o PowerShell 5.1 e o Bloco de Notas precisam do BOM para ler acentos em UTF-8
def com_bom(p): d = p.read_bytes(); return d if d.startswith(BOM) else BOM + d
def crlf(d): return d.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
with zipfile.ZipFile(saida, 'w', zipfile.ZIP_DEFLATED) as z:
    for nome in ['index.html', 'app.js', 'dsp.js', 'xover.js', 'manifest.webmanifest', 'MANUAL.md' if en else 'LEIAME.md',
                 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png']:
        z.write(fonte / nome, f'{pasta}/app/{nome}')
    z.write(win / 'autoeq.ico', f'{pasta}/autoeq.ico')
    for nome in ['servidor.ps1', 'instalar.ps1', 'desinstalar.ps1']:
        z.writestr(f'{pasta}/{nome}', crlf(com_bom((fonte / 'windows' / nome))))
    leiame = raiz / 'ingles/pacote/READ ME WINDOWS.txt' if en else win / 'LEIA-ME WINDOWS.txt'
    z.writestr(f'{pasta}/{leiame.name}', crlf(com_bom(leiame)))
    z.writestr(f'{pasta}/LICENSE.txt', crlf((raiz / 'LICENSE').read_bytes()))
    for nome, ingles in [('Instalar.bat', 'Install.bat'), ('Abrir sem instalar.bat', 'Open without installing.bat')]:
        d = (win / nome).read_bytes(); assert all(b < 128 for b in d), nome + ' precisa ser só ASCII'
        z.writestr(f'{pasta}/{ingles if en else nome}', crlf(d))
print(saida.relative_to(raiz), f'{saida.stat().st_size/1024:.0f} KB')
