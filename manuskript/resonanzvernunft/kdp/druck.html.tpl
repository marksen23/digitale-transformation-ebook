<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>$title$</title>
<meta name="author" content="$for(author)$$author$$endfor$">
<link rel="stylesheet" href="druck.css">
</head>
<body>
<section class="vorspann schmutztitel"><p>$title$</p></section>
<section class="vorspann titel">
<p class="autor">$for(author)$$author$$endfor$</p>
<p class="haupt">$title$</p>
<p class="unter">$subtitle$</p>
</section>
<section class="vorspann impressum">
<p>© [Jahr] Markus Oehring</p>
<p>Alle Rechte vorbehalten.</p>
<p>[Impressum: Name und ladungsfähige Anschrift]</p>
<p>ISBN: [wird von KDP vergeben oder eigene ISBN]</p>
<p>An der Ausarbeitung des Textes waren Sprachmodelle beteiligt; siehe „Zur Entstehung dieses Buches“.</p>
</section>
<nav id="TOC" class="vorspann">
<p class="inhalt">Inhalt</p>
$toc$
</nav>
$body$
</body>
</html>
