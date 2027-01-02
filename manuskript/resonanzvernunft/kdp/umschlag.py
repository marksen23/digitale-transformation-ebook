#!/usr/bin/env python3
"""Baut den Umschlag: Taschenbuch (Rückseite + Rücken + Vorderseite, mit Beschnitt)
und eBook-Titelbild. Aufruf über build-kdp.sh.

  AUTOR="Vorname Nachname" PAPIER=weiss|creme python3 kdp/umschlag.py <Seitenzahl>

Rückenbreite = Seitenzahl × Papierfaktor (Zoll je Seite). Die Faktoren sind aus
dem Gedächtnis eingetragen und vor dem Hochladen am KDP-Umschlagrechner zu
prüfen; KDP weist einen Umschlag mit falscher Rückenbreite ab.
"""
import html, math, os, subprocess, sys
from weasyprint import HTML

AUTOR = os.environ.get("AUTOR", "Markus Oehring")
PAPIER = os.environ.get("PAPIER", "weiss")
FAKTOR = {"weiss": 0.002252, "creme": 0.0025}[PAPIER]
seiten = int(sys.argv[1]); seiten += seiten % 2

TITEL = "Resonanzvernunft"
UNTER = "Erkennen, Handeln und Sein<br>im Zwischen von Mensch und Maschine"
KLAPPE = [
 "Die Debatte über künstliche Intelligenz vergleicht zwei fertige Größen, Mensch und Maschine, und fragt, wer was kann. Dieses Buch fragt, was zwischen beiden geschieht.",
 "Wer mit einem Sprachmodell an einem Text, einer Diagnose oder einer Rechtsfrage arbeitet, kennt die Erfahrung: Am Ende steht ein Gedanke, der weder im eigenen Entwurf noch in der Ausgabe der Maschine stand. Im Anschluss an Hartmut Rosa und in Abgrenzung von ihm entwickelt das Buch drei Bedingungen, unter denen eine Maschine antwortet und nicht bloß ein Echo gibt: Das Gegenüber muss Widerstand bieten, der Mensch muss sich irritieren lassen, und der Ausgang muss offen sein.",
 "Daraus folgen eine Kritik an digitalen Architekturen, die Reibung, Pausen und Überraschung beseitigen, ein Resonanzimperativ als Maßstab für ihre Gestaltung und die These, dass die Maschine antworten kann, ohne etwas zu meinen.",
]
DUNKEL, HELL, AKZENT = "#14202b", "#f1e9d8", "#d9a441"

def motiv(cx, cy, r):
    """Zwei Kreise, deren Überschneidung leuchtet: das Zwischen."""
    d = r * 0.9; h = math.sqrt(r*r - (d/2)**2)
    linse = f"M {cx} {cy-h} A {r} {r} 0 0 1 {cx} {cy+h} A {r} {r} 0 0 1 {cx} {cy-h} Z"
    return (f'<path d="{linse}" fill="{AKZENT}" opacity="0.85"/>'
            f'<circle cx="{cx-d/2}" cy="{cy}" r="{r}" fill="none" stroke="{HELL}" stroke-width="0.6" opacity="0.75"/>'
            f'<circle cx="{cx+d/2}" cy="{cy}" r="{r}" fill="none" stroke="{HELL}" stroke-width="0.6" opacity="0.75"/>')

DEFS = ""

def vorderseite(x, w, hgt, k=1.0):
    """Titel, Motiv, Autor; k skaliert die Schrift (eBook-Bild ist größer)."""
    m = x + w/2
    return f'''
<div class="t" style="left:{x}pt;width:{w}pt;top:{hgt*0.12}pt;font-size:{35*k}pt">{TITEL}</div>
<div class="t u" style="left:{x+w*0.14}pt;width:{w*0.72}pt;top:{hgt*0.215}pt;font-size:{11.5*k}pt">{UNTER}</div>
<div class="t a" style="left:{x}pt;width:{w}pt;top:{hgt*0.865}pt;font-size:{14*k}pt">{html.escape(AUTOR)}</div>'''

CSS = f'''
html,body{{margin:0;background:{DUNKEL};color:{HELL};font-family:"Caladea","Liberation Serif",serif}}
svg{{position:absolute;left:0;top:0}}
div{{position:absolute}}
.t{{text-align:center;line-height:1.2}}
.u{{font-style:italic;line-height:1.35;opacity:.9}}
.a{{letter-spacing:.06em}}
.k{{font-size:9.6pt;line-height:1.45;text-align:justify;hyphens:auto}}
.k p{{margin:0 0 .8em}}
.r{{transform-origin:0 0;transform:rotate(-90deg);white-space:nowrap;font-size:11pt;line-height:1}}
'''

def seite(w, h, inhalt):
    return (f'<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>@page{{size:{w}pt {h}pt;margin:0}}{CSS}</style></head>'
            f'<body>{inhalt}</body></html>')

# ── Taschenbuch: 5,5 × 8,5 Zoll, 0,125 Zoll Beschnitt ringsum ──────────────
B, TW, TH = 9.0, 396.0, 612.0
ruecken = seiten * FAKTOR * 72
W, H = 2*B + 2*TW + ruecken, TH + 2*B
xr = B + TW            # linker Rand des Rückens
xv = xr + ruecken      # linker Rand der Vorderseite
svg = (f'<svg width="{W}pt" height="{H}pt" viewBox="0 0 {W} {H}">{DEFS}'
       f'{motiv(xv + TW/2, B + TH*0.55, 92)}{motiv(B + TW/2, B + TH*0.68, 20)}</svg>')
rand = 50
klappe = "".join(f"<p>{html.escape(p)}</p>" for p in KLAPPE)
ry = B + TH - 40       # Rückentext läuft von unten nach oben (deutsche Konvention)
buch = svg + vorderseite(xv, TW, H) + f'''
<div class="k" style="left:{B+rand}pt;width:{TW-2*rand}pt;top:{B+70}pt">{klappe}</div>
<div class="r" style="left:{xr + ruecken/2 - 5.5}pt;top:{ry}pt">{TITEL}<span style="display:inline-block;width:250pt"></span>{html.escape(AUTOR)}</div>'''
# Unten rechts auf der Rückseite bleibt frei: dort setzt KDP den Strichcode.
HTML(string=seite(W, H, buch)).write_pdf("ausgabe/Resonanzvernunft-Umschlag-Taschenbuch.pdf")

# ── eBook: 1600 × 2560 Pixel ───────────────────────────────────────────────
EW, EH = 400.0, 640.0
e = (f'<svg width="{EW}pt" height="{EH}pt" viewBox="0 0 {EW} {EH}">{DEFS}{motiv(EW/2, EH*0.55, 96)}</svg>'
     + vorderseite(0, EW, EH))
HTML(string=seite(EW, EH, e)).write_pdf("ausgabe/_titel.pdf")
subprocess.run(["pdftoppm", "-jpeg", "-jpegopt", "quality=92", "-scale-to-x", "1600", "-scale-to-y", "2560",
                "-singlefile", "ausgabe/_titel.pdf", "ausgabe/Resonanzvernunft-Titelbild"], check=True)
os.remove("ausgabe/_titel.pdf")
print(f"Umschlag: {seiten} Seiten, Papier {PAPIER}, Rücken {ruecken/72:.4f} Zoll, Gesamt {W/72:.4f} × {H/72:.3f} Zoll")
