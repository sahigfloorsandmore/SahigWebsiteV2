"""Builds /blog, /about, /book, /property-managers-realtors, /services, /areas, sitemap.xml and robots.txt as plain HTML.

Run from anywhere:  python build/pages.py
Text lives in build/articles/*.md, build/services.py and build/areas.py. No packages needed.
Add --preview FOLDER to write a copy whose links end in index.html.
"""
import html, json, re, sys
from datetime import date
from pathlib import Path
from areas import AREAS
from services import SERVICES, STEPS

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://sahig.ca"
PREVIEW = Path(sys.argv[sys.argv.index("--preview") + 1]) if "--preview" in sys.argv else None
OUT = PREVIEW or ROOT
UPDATED = "2027-01-01"  # change when the About or service text changes
NAME = "Sahig Design and Construction"
CITIES = ["Vancouver", "Burnaby", "Surrey", "White Rock", "Richmond", "Delta", "North Vancouver", "West Vancouver", "Coquitlam", "Port Coquitlam", "Port Moody", "New Westminster", "Langley", "Abbotsford", "Maple Ridge", "Pitt Meadows", "Mission", "Chilliwack"]
e = html.escape
ALTS = json.loads((Path(__file__).parent / "photos.json").read_text(encoding="utf-8"))
SIZE = {k: v[1:] for k, v in ALTS.items()}
ALT = {k: v[0] for k, v in ALTS.items()}
# City pages describe each photo in the same words as the homepage portfolio.
TILES = {n: (int(w), int(h), html.unescape(a)) for n, w, h, a in re.findall(r'src="portfolio/([\w-]+)\.webp" width="(\d+)" height="(\d+)"[^>]*? alt="([^"]*)"', (ROOT / "index.html").read_text(encoding="utf-8"))}
for n, (w, h, a) in TILES.items():
    SIZE.setdefault(n, [w, h])
    ALT.setdefault(n, a)

# Opens and closes the top menu. The homepage carries the same script.
MENU_JS = """<script>
(d=>{const h=d.querySelector('header'),b=h.querySelector('.menu'),s=h.querySelector('.drop'),small=matchMedia('(max-width:1100px)');let byHover=false,t;
const menu=on=>{h.classList.toggle('navopen',on);b.setAttribute('aria-expanded',on);if(on)s.open=true},shut=()=>{s.open=byHover=false;menu(false)};
b.onclick=()=>menu(!h.classList.contains('navopen'));
s.onpointerenter=e=>{clearTimeout(t);if(e.pointerType==='mouse'&&!small.matches&&!s.open)s.open=byHover=true};
s.onpointerleave=e=>{if(byHover&&e.pointerType==='mouse')t=setTimeout(shut,250)};
s.firstElementChild.onclick=e=>{if(byHover){e.preventDefault();byHover=false}};
d.addEventListener('click',e=>{if(!h.contains(e.target)||e.target.closest('nav a'))shut()});
h.addEventListener('focusout',e=>{if(e.relatedTarget&&!small.matches&&!s.contains(e.relatedTarget))s.open=byHover=false});
d.addEventListener('keydown',e=>{if(e.key!=='Escape'||!(s.open||h.classList.contains('navopen')))return;const back=small.matches?b:s.firstElementChild,inside=h.contains(d.activeElement);shut();if(inside)back.focus()});
small.onchange=shut})(document)
</script>"""


def link(depth, path=""):
    """Relative link to a page, from a page `depth` folders down."""
    page, _, frag = path.partition("#")
    up = "../" * depth
    if PREVIEW:
        page = (page + "/" if page else "") + "index.html"
    return (up + page or "./") + (f"#{frag}" if frag else "")


def img(depth, name, sizes="", lazy=True, cls="", alt=None):
    w, h = SIZE[name]
    return (f'<img src="{"../" * depth}portfolio/{name}.webp" width="{w}" height="{h}" alt="{e(alt or ALT[name])}"'
            + (f' class="{cls}"' if cls else "") + (' loading="lazy"' if lazy else ' fetchpriority="high"') + ">")


def inline(text, depth):
    text = e(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    return re.sub(r"\[([^\]]+)\]\((estimate|(?:services|blog|areas)/[\w-]+)\)", lambda m: f'<a href="{link(depth, "#estimate" if m[2] == "estimate" else m[2])}">{m[1]}</a>', text)


def cities(depth):
    """The cities we serve, linked where there is a page."""
    pages = {a["name"]: a["slug"] for a in AREAS}
    names = [f'<a href="{link(depth, "areas/" + pages[c])}">{c}</a>' if c in pages else c for c in CITIES]
    return ", ".join(names[:-1]) + " and " + names[-1]


def slugify(t):
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")


def markdown(text, depth):
    out, toc, block, kind = [], [], [], None

    def flush():
        nonlocal block, kind
        if kind in ("ul", "ol"):
            out.append(f"<{kind}>" + "".join(f"<li>{inline(x, depth)}</li>" for x in block) + f"</{kind}>")
        elif kind == "table":
            rows = [[c.strip() for c in r.strip("|").split("|")] for r in block]
            head = "".join(f'<th scope="col">{inline(c, depth)}</th>' for c in rows[0])
            body = "".join("<tr>" + f'<th scope="row">{inline(r[0], depth)}</th>' + "".join(f"<td>{inline(c, depth)}</td>" for c in r[1:]) + "</tr>" for r in rows[1:])
            out.append(f'<div class="scroll" tabindex="0" role="region" aria-label="Comparison table"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>')
        block, kind = [], None

    for line in text.split("\n"):
        line = line.strip()
        now = "ul" if line.startswith("- ") else "ol" if line.startswith("1. ") else "table" if line.startswith("|") else None
        # "### 1. Title" is a heading, not a list
        if now != kind:
            flush()
        if now:
            kind = now
            block.append(line[2:] if now == "ul" else line[3:] if now == "ol" else line)
        elif line.startswith("### "):
            out.append(f"<h3>{inline(line[4:], depth)}</h3>")
        elif line.startswith("## "):
            sid = slugify(line[3:])
            toc.append((sid, line[3:]))
            out.append(f'<h2 id="{sid}">{inline(line[3:], depth)}</h2>')
        elif line:
            out.append(f"<p>{inline(line, depth)}</p>")
    flush()
    return "\n".join(out), toc


def crumbs(depth, trail):
    parts = [("Home", "")] + trail
    items = "".join(f'<li><a href="{link(depth, p)}">{e(n)}</a></li>' if i < len(parts) - 1 else f'<li aria-current="page">{e(n)}</li>' for i, (n, p) in enumerate(parts))
    data = {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": f"{SITE}/{p}"} for i, (n, p) in enumerate(parts)]}
    return f'<nav class="crumbs" aria-label="Breadcrumb"><ol>{items}</ol></nav>', data


def page(path, title, description, body, graph, image="open-plan-kitchen-living-room-renovation", kind="website", ask=True):
    depth = path.count("/") + 1
    up = "../" * depth
    u = lambda p="": link(depth, p)
    url = f"{SITE}/{path}"
    data = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")
    picture = image if "." in image else f"portfolio/{image}.webp"
    form = "#quote" if 'id="quote"' in body else u("#estimate")
    here = lambda p: ' aria-current="page"' if path == p else ""
    menu = "".join(f'<a href="{u("services/" + s["slug"])}"{here("services/" + s["slug"])}>{e(s["name"])}</a>' for s in SERVICES)
    services = "".join(f'<li><a href="{u("services/" + s["slug"])}">{e(s["name"])}</a></li>' for s in SERVICES)
    invite = f"""<section class="ask"><img class="seal" src="{up}logo/sahig-warranty-insured-badge.svg" width="600" height="600" alt="Badge: up to 2 years installation warranty, insured, WorkSafeBC coverage" loading="lazy"><div><h2>What should we build?</h2><p>Tell us about the space. The visit and the estimate are free.</p><p class="sure">Insured, with WorkSafeBC coverage and a warranty. <a href="{u("#covered")}">See what's covered</a></p></div>
  <div class="cta"><a class="btn big go" href="{u("#estimate")}">Get my free estimate</a><a class="line" href="tel:+17789567287">Call (778) 956-7287</a></div></section>
""" if ask else ""
    doc = f"""<!DOCTYPE html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<title>{e(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{e(description)}">
<link rel="canonical" href="{url}">
<meta name="robots" content="max-snippet:-1, max-image-preview:large">
<meta property="og:type" content="{kind}">
<meta property="og:site_name" content="{NAME}">
<meta property="og:locale" content="en_CA">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(description)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/{picture}">
<meta name="theme-color" content="#0c0d0b">
<link rel="icon" href="{up}favicon.ico?v=2" sizes="16x16 24x24 32x32 48x48 64x64 256x256">
<link rel="icon" type="image/svg+xml" href="{up}logo/favicon.svg?v=2">
<link rel="apple-touch-icon" href="{up}logo/phone-home-screen-180.png?v=2">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400..800&amp;display=swap">
<link rel="stylesheet" href="{up}style.css?v=2">
<link rel="stylesheet" href="{up}pages.css?v=4">
<script type="application/ld+json">{data}</script>
</head>
<body class="page">
<a class="skip" href="#main">Skip to the page</a>
<header>
  <a class="mark" href="{u()}" aria-label="{NAME}, home"><img src="{up}logo/sahig-wordmark-dark.svg?v=3" alt="" width="115" height="34"><span aria-hidden="true">Design<br>and Construction</span></a>
  <nav id="nav" aria-label="Main"><details class="drop"><summary>Services</summary><div>{menu}<a class="every" href="{u("services")}"{here("services")}>See all services</a></div></details><a href="{u("#projects")}">Portfolio</a><a href="{u("blog")}"{here("blog")}>Guides</a><a href="{u("about")}"{here("about")}>About</a></nav>
  <a class="tel" href="tel:+17789567287">(778) 956-7287</a>
  <a class="btn go" href="{form}">Free estimate</a>
  <button type="button" class="menu" aria-expanded="false" aria-controls="nav" aria-label="Menu"><i></i></button>
</header>
{MENU_JS}
<main id="main">
{body}
</main>
<div id="rest">
{invite}<footer>
  <div class="who"><img src="{up}logo/sahig-logo-design-and-construction-dark.svg?v=2" alt="{NAME}" width="320" height="119" loading="lazy">
    <p>We draw it, show it to you in 3D, then build it.</p>
    <ul class="social" aria-label="Our profiles"><li><a href="https://www.google.com/maps?cid=2953526309058410965">Google</a></li><li><a href="https://www.facebook.com/profile.php?id=61588266270369">Facebook</a></li><li><a href="https://www.instagram.com/sahigconstruction/">Instagram</a></li><li><a href="https://www.yelp.ca/biz/sahig-floors-and-more-abbotsford">Yelp</a></li></ul></div>
  <nav class="does" aria-labelledby="f-does"><h2 id="f-does">Services</h2><ul>{services}</ul></nav>
  <nav aria-labelledby="f-more"><h2 id="f-more">Company</h2><ul><li><a href="{u("#projects")}">Portfolio</a></li><li><a href="{u("#reviews")}">Reviews</a></li><li><a href="{u("blog")}">Guides</a></li><li><a href="{u("about")}">About</a></li><li><a href="{u("#estimate")}">Free estimate</a></li><li><a href="{u("property-managers-realtors")}">Managers and realtors</a></li><li><a href="https://delivery.sahig.ca/">Delivery and moving</a></li></ul></nav>
  <div class="reach"><h2>Contact</h2>
    <ul><li><a class="call" href="tel:+17789567287">(778) 956-7287</a><a href="mailto:mark@sahig.ca">mark@sahig.ca</a></li><li><a class="call" href="tel:+17788376496">(778) 837-6496</a><a href="mailto:marvin@sahig.ca">marvin@sahig.ca</a></li><li><a href="mailto:admin@sahig.ca">admin@sahig.ca</a></li></ul>
    <p>31053 Peardonville Rd<br>Abbotsford, BC V2T 6K7</p><p>Monday to Friday, 8:00 am to 5:00 pm</p>
    <a class="line" href="https://www.google.com/maps/dir/?api=1&amp;destination=31053+Peardonville+Rd,+Abbotsford,+BC">Get directions</a></div>
  <div class="end"><p>© 2026 Sahig Floors and More Ltd., operating as {NAME}. <a href="{u("privacy")}">Privacy</a></p><p>Homes and businesses from Vancouver to Chilliwack</p></div>
</footer>
</div>
</body>
</html>
"""
    f = OUT / path / "index.html"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(doc, encoding="utf-8", newline="\n")
    PAGES.append((url, kind_date.get(path, UPDATED)))


PAGES, kind_date = [], {}
BUSINESS = {"@type": "HomeAndConstructionBusiness", "@id": f"{SITE}/#business", "name": NAME, "alternateName": "Sahig Floors and More", "legalName": "Sahig Floors and More Ltd.", "url": f"{SITE}/", "telephone": "+1-778-956-7287",
            "sameAs": ["https://www.google.com/maps?cid=2953526309058410965", "https://www.facebook.com/profile.php?id=61588266270369", "https://www.instagram.com/sahigconstruction/", "https://www.yelp.ca/biz/sahig-floors-and-more-abbotsford"],
            "address": {"@type": "PostalAddress", "streetAddress": "31053 Peardonville Rd", "addressLocality": "Abbotsford", "addressRegion": "BC", "postalCode": "V2T 6K7", "addressCountry": "CA"}}

# articles
ARTICLES = []
for f in (Path(__file__).parent / "articles").glob("*.md"):
    head, body = f.read_text(encoding="utf-8").split("\n\n", 1)
    a = dict(l.split(": ", 1) for l in head.split("\n"))
    a.update(slug=f.stem, body=body, day=date.fromisoformat(a["date"]), minutes=max(2, round(len(body.split()) / 220)))
    ARTICLES.append(a)
ARTICLES.sort(key=lambda a: a["title"])
ARTICLES.sort(key=lambda a: a["day"], reverse=True)
BY = {a["slug"]: a for a in ARTICLES}
SERVICE = {s["slug"]: s for s in SERVICES}
nice = lambda d: f"{d:%B} {d.day}, {d.year}"


def card(depth, a, tag="h2"):
    return f'<li><a href="{link(depth, "blog/" + a["slug"])}">{img(depth, a["image"])}<{tag}>{e(a["title"])}</{tag}></a><p>{e(a["description"])}</p><p class="when">{e(a["topic"])}, <time datetime="{a["date"]}">{nice(a["day"])}</time></p></li>'


for a in ARTICLES:
    path = "blog/" + a["slug"]
    kind_date[path] = a["date"]
    text, toc = markdown(a["body"], 2)
    nav, trail = crumbs(2, [("Blog", "blog"), (a["title"], path)])
    s = SERVICE[a["service"]]
    more = [x for x in ARTICLES if x is not a][:3]
    contents = "".join(f'<li><a href="#{i}">{e(t)}</a></li>' for i, t in toc)
    body = f"""<article class="post">
<div class="title band">{nav}<h1>{e(a["title"])}</h1><p class="lede">{e(a["description"])}</p>
<p class="when">By Sahig, <time datetime="{a["date"]}">{nice(a["day"])}</time>, {a["minutes"]} minute read</p></div>
<figure class="lead">{img(2, a["image"], lazy=False)}<figcaption>{e(ALT[a["image"]])}</figcaption></figure>
<div class="read band"><details class="toc" open><summary>In this guide</summary><ol>{contents}</ol></details>
<div class="text">
{text}
<aside><h2>We do this work</h2><p>{e(s["lead"])}</p><p><a href="{link(2, "services/" + s["slug"])}">{e(s["name"])}</a></p></aside>
</div></div></article>
<section class="band more-guides"><h2>More guides</h2><ul class="cards">{"".join(card(2, x, "h3") for x in more)}</ul></section>"""
    page(path, a["seo"], a["description"], body, [
        {"@type": "BlogPosting", "@id": f"{SITE}/{path}#article", "headline": a["title"], "description": a["description"], "datePublished": a["date"], "articleSection": a["topic"], "inLanguage": "en-CA",
         "image": f'{SITE}/portfolio/{a["image"]}.webp', "mainEntityOfPage": f"{SITE}/{path}", "author": {"@id": f"{SITE}/#business"}, "publisher": {"@id": f"{SITE}/#business"}}, trail, BUSINESS], a["image"], "article")

nav, trail = crumbs(1, [("Blog", "blog")])
page("blog", "Renovation Guides for BC Homeowners | Sahig Blog", "Guides from our crew on renovation timelines, design-build, tile, heated floors, decks and ducts for homes in Metro Vancouver and the Fraser Valley.",
     f'<div class="title band">{nav}<h1>Renovation guides from our crew</h1><p class="lede">Timelines, permits, tile, decks and ducts, explained by the people who do the work.</p></div><section class="band list"><h2 class="vh">All guides</h2><ul class="cards">{"".join(card(1, a, "h3") for a in ARTICLES)}</ul></section>',
     [{"@type": "Blog", "@id": f"{SITE}/blog#blog", "name": "Sahig renovation guides", "url": f"{SITE}/blog", "publisher": {"@id": f"{SITE}/#business"}, "blogPost": [{"@type": "BlogPosting", "headline": a["title"], "url": f'{SITE}/blog/{a["slug"]}', "datePublished": a["date"]} for a in ARTICLES]}, trail, BUSINESS])

# services
for s in SERVICES:
    path = "services/" + s["slug"]
    nav, trail = crumbs(2, [("Services", "services"), (s["name"], path)])
    offer = "".join(f"<li><h3>{e(t)}</h3><p>{e(d)}</p></li>" for t, d in s["offer"])
    photos = "".join(f'<li><figure>{img(2, n)}<figcaption>{e(c)}</figcaption></figure></li>' for n, c in s["photos"])
    facts = "".join(f"<div><dt>{e(t)}</dt><dd>{e(d)}</dd></div>" for t, d in s["facts"])
    steps = "".join(f"<li><b>{e(t)}</b><span>{e(d)}</span></li>" for t, d in STEPS)
    faq = "".join(f"<dt>{e(q)}</dt><dd>{e(x)}</dd>" for q, x in s["faq"])
    guides = "".join(f'<li><a href="{link(2, "blog/" + g)}">{e(BY[g]["title"])}</a></li>' for g in s["guides"])
    others = "".join(f'<li><a href="{link(2, "services/" + o["slug"])}">{e(o["name"])}</a></li>' for o in SERVICES if o is not s)
    places = "".join(f'<li><a href="{link(2, "areas/" + a["slug"])}">{e(a["name"])}</a></li>' for a in AREAS if s["slug"] in a["services"])
    review = f'<section class="band quote"><blockquote><p>{e(s["review"][0])}</p><footer>{e(s["review"][1])}, reviewing MCN, our company</footer></blockquote></section>' if "review" in s else ""
    extra = f'<a class="line" href="{s["link"][1]}">{e(s["link"][0])}</a>' if "link" in s else '<a class="line" href="tel:+17789567287">Call (778) 956-7287</a>'
    body = f"""<section class="hero"><div>{nav}<h1>{e(s["h1"])}</h1><p>{e(s["lead"])}</p><div class="cta"><a class="btn big go" href="{link(2, "#estimate")}">Get my free estimate</a>{extra}</div></div>{img(2, s["photo"], lazy=False)}</section>
<section class="band offer"><h2>What we do</h2><ul>{offer}</ul></section>
{f'<section class="band shots"><h2>From our projects</h2><ul tabindex="0" aria-label="Project photos">{photos}</ul></section>' if photos else ""}
<section class="band facts"><h2>{e(s["facts_title"])}</h2><dl>{facts}</dl></section>
{review}
<section class="band runs"><h2>How your project runs</h2><ol>{steps}</ol></section>
<section class="band split asked"><div><h2>Questions people ask</h2><dl>{faq}</dl></div><div>{f'<h2>Read more</h2><ul class="guides">{guides}</ul>' if guides else ""}<h2>Other services</h2><ul class="others">{others}</ul>{f'<h2>See this work by city</h2><ul class="others">{places}</ul>' if places else ""}</div></section>"""
    page(path, s["title"], s["description"], body, [
        {"@type": "Service", "@id": f"{SITE}/{path}#service", "name": s["name"], "description": s["description"], "url": f"{SITE}/{path}", "image": f'{SITE}/portfolio/{s["photo"]}.webp', "provider": {"@id": f"{SITE}/#business"}, "areaServed": CITIES}, trail, BUSINESS], s["photo"])

nav, trail = crumbs(1, [("Services", "services")])
cards = "".join(f'<li><a href="{link(1, "services/" + s["slug"])}">{img(1, s["photo"])}<h2>{e(s["name"])}</h2></a><p>{e(s["lead"])}</p></li>' for s in SERVICES)
page("services", "Renovation, Kitchen, Bathroom and Flooring Services | Sahig", "Design-build, home and commercial renovations, kitchens, bathrooms, floors, yards and metal work by one team in Metro Vancouver and the Fraser Valley.",
     f'<div class="title band">{nav}<h1>Our services</h1><p class="lede">Residential and commercial, from the first drawing to the finished floor.</p></div><section class="band list"><ul class="cards">{cards}</ul></section>', [trail, BUSINESS])

# cities: only those with photos of real work there
for a in AREAS:
    path = "areas/" + a["slug"]
    nav, trail = crumbs(2, [("Where we work", "#areas"), (a["name"], path)])
    jobs = ""
    for title, text, photos in a["jobs"]:
        shots = "".join(f'<li style="--r:{TILES[n][0] / TILES[n][1]:.3f}"><figure>{img(2, n, alt=TILES[n][2])}<figcaption>{e(c)}</figcaption></figure></li>' for n, c in photos)
        jobs += f'<section class="band job{" one" if len(photos) == 1 else ""}"><div><h2>{e(title)}</h2><div class="words">{"".join(f"<p>{inline(x, 2)}</p>" for x in text)}</div></div><ul>{shots}</ul></section>\n'
    facts = f'<section class="band facts"><h2>{e(a["facts_title"])}</h2><dl>{"".join(f"<div><dt>{e(t)}</dt><dd>{e(d)}</dd></div>" for t, d in a["facts"])}</dl></section>\n' if "facts" in a else ""
    faq = "".join(f"<dt>{e(q)}</dt><dd>{inline(x, 2)}</dd>" for q, x in a["faq"])
    does = "".join(f'<li><a href="{link(2, "services/" + x)}">{e(SERVICE[x]["name"])}</a></li>' for x in a["services"])
    guides = "".join(f'<li><a href="{link(2, "blog/" + g)}">{e(BY[g]["title"])}</a></li>' for g in a.get("guides", []))
    near = "".join(f'<li><a href="{link(2, "areas/" + o["slug"])}">{e(o["name"])}</a></li>' for o in AREAS if o is not a)
    body = f"""<section class="hero"><div>{nav}<h1>{e(a["h1"])}</h1><p>{e(a["lead"])}</p><div class="cta"><a class="btn big go" href="{link(2, "#estimate")}">Get my free estimate</a><a class="line" href="tel:+17789567287">Call (778) 956-7287</a></div></div>{img(2, a["photo"], lazy=False, alt=TILES[a["photo"]][2])}</section>
{jobs}{facts}<section class="band split asked"><div><h2>Questions about work in {e(a["name"])}</h2><dl>{faq}</dl></div><div>{f'<h2>Read more</h2><ul class="guides">{guides}</ul>' if guides else ""}<h2>What we do in {e(a["name"])}</h2><ul class="others">{does}</ul><h2>Our work in other cities</h2><ul class="others">{near}</ul></div></section>"""
    page(path, a["title"], a["description"], body, [
        {"@type": "Service", "@id": f"{SITE}/{path}#service", "name": a["h1"], "description": a["description"], "url": f"{SITE}/{path}", "image": f'{SITE}/portfolio/{a["photo"]}.webp', "provider": {"@id": f"{SITE}/#business"},
         "serviceType": [SERVICE[x]["name"] for x in a["services"]], "areaServed": {"@type": "City", "name": a["name"], "containedInPlace": {"@type": "AdministrativeArea", "name": "British Columbia"}}}, trail, BUSINESS], a["photo"])

# about
nav, trail = crumbs(1, [("About", "about")])
page("about", "About Sahig Design and Construction in Abbotsford, BC", "Sahig started with floors and now designs, renovates and builds homes and commercial spaces from Abbotsford, across Metro Vancouver and the Fraser Valley.",
     f"""<section class="hero"><div>{nav}<h1>We started with floors. Now we build the whole room.</h1><p>The word Sahig literally means floor. From our base in Abbotsford, we now draw, design, renovate and build homes and commercial spaces across Metro Vancouver and the Fraser Valley.</p><div class="cta"><a class="btn big go" href="{link(1, "#estimate")}">Get my free estimate</a><a class="line" href="{link(1, "#projects")}">See our work</a></div></div>{img(1, "open-plan-kitchen-living-room-renovation", lazy=False)}</section>
<section class="band offer"><h2>What you can expect</h2><ul>
<li><h3>Local roots</h3><p>You'll find us at 31053 Peardonville Rd in Abbotsford. We know the local styles and what our wet climate does to a building.</p></li>
<li><h3>Exacting standards</h3><p>We don't settle for "good enough". Precision goes into every cut and every plank.</p></li>
<li><h3>Transparent service</h3><p>No hidden fees and no complicated jargon. You get honest advice and clear communication from the first measurement to the final walkthrough.</p></li>
<li><h3>Design first</h3><p>We always start with drawings and a 3D rendered design, so you see the space before we build it.</p></li>
<li><h3>Insured, with WorkSafeBC coverage</h3><p>Our company is insured, and we have WorkSafeBC coverage for our workers.</p></li>
<li><h3>Up to 2 years of warranty</h3><p>We warranty our installation for up to 2 years. Terms and conditions apply when the materials aren't from us or our partner supplier. The manufacturer's warranty is separate. Your exact warranty is written in the contract you sign when you go ahead with us.</p></li></ul></section>
<section class="band facts"><h2>Our mission</h2><p class="lede">To bridge the gap between high-end design and competitive pricing, so homeowners and businesses across the Lower Mainland can enjoy a space that is beautifully designed and professionally built.</p></section>
<section class="band names"><h2>Our names</h2><p>You may know us as Sahig Floors and More. That is still our legal name, Sahig Floors and More Ltd. We now operate as {NAME}, because design, renovation and building have become a big part of what we do. Some of our reviews mention MCN, which is our company too.</p></section>
<section class="band split asked"><div><h2>Where we work</h2><p class="lede">{cities(1)}.</p><p>Choose a linked city to see photos of our work there.</p></div><div><h2>What we do</h2><ul class="others">{"".join(f'<li><a href="{link(1, "services/" + s["slug"])}">{e(s["name"])}</a></li>' for s in SERVICES)}</ul></div></section>""",
     [{"@type": "AboutPage", "@id": f"{SITE}/about#page", "url": f"{SITE}/about", "name": f"About {NAME}", "about": {"@id": f"{SITE}/#business"}}, trail, BUSINESS], "open-plan-kitchen-living-room-renovation")

# book: the page to link from Google, Facebook and Instagram. The form is copied from index.html, so change it there.
nav, trail = crumbs(1, [("Free estimate", "book")])
quote = re.search(r'<form id="quote">.*?</form>', (ROOT / "index.html").read_text(encoding="utf-8"), re.S)[0].replace('href="privacy"', f'href="{link(1, "privacy")}"')
page("book", "Book a Free Visit and Estimate in Abbotsford | Sahig", "Book a free visit and estimate for your renovation, kitchen, bathroom, floors or business space. Send a few details and photos, or call (778) 956-7287.",
     f"""<section class="book band">
<div class="bookhead">{nav}<h1>Book your free visit and estimate</h1><p class="lede">Send a few details. We'll contact you to set a day and time.</p></div>
{quote}
<div class="after"><h2>What happens next</h2>
<ol><li><b>We contact you</b><span>By phone or email, whichever you choose.</span></li><li><b>We visit the space</b><span>We look at it together and talk through what you want.</span></li><li><b>You get your estimate</b><span>The visit and the estimate are free.</span></li></ol>
<p class="sure">Insured, with WorkSafeBC coverage and a warranty. <a href="{link(1, "#covered")}">See what's covered</a></p>
<p>Rather talk? Call <a href="tel:+17789567287">(778) 956-7287</a>, Monday to Friday, 8:00 am to 5:00 pm.</p></div>
</section>
<script type="module" src="../quote.js"></script>""",
     [{"@type": "ContactPage", "@id": f"{SITE}/book#page", "url": f"{SITE}/book", "name": "Book a free visit and estimate", "about": {"@id": f"{SITE}/#business"}}, trail, BUSINESS], "brand/sizes/link-preview-1200x630.png?v=2", ask=False)

# property managers and realtors: the page our introduction emails link to. Same form as /book.
# Say only what the rest of the site says. No response times, prices, client names or emergency work.
path = "property-managers-realtors"
kind_date[path] = "2027-01-02"
nav, trail = crumbs(1, [("Property managers and realtors", path)])
job_form = quote.replace("Which rooms, what you want to change, your city", "The address, what needs doing, and when we can see it").replace("Get my free estimate", "Send us this job")
assert job_form.count("Send us this job") == 1 and "The address, what" in job_form


def job(title, words, photos):
    shots = "".join(f'<li style="--r:{TILES[n][0] / TILES[n][1]:.3f}"><figure>{img(1, n, alt=TILES[n][2])}<figcaption>{e(c)}</figcaption></figure></li>' for n, c in photos)
    return f'<section class="band job"><div><h2>{e(title)}</h2><div class="words">{"".join(f"<p>{inline(x, 1)}</p>" for x in words)}</div></div><ul>{shots}</ul></section>\n'


PRO_SERVICES = ["flooring", "bathroom-renovations", "kitchen-renovations", "home-renovations", "commercial-renovations", "floor-levelling", "epoxy-floors", "yards-and-landscaping"]
title = "Contractor for Property Managers and Realtors | Sahig"
description = "Floors, bathrooms, kitchens and common areas for property managers, stratas, landlords and realtors, from Vancouver to Chilliwack. Insured. Free estimate."
photo = "amenity-lounge-wood-floor-pool-table-north-vancouver"
page(path, title, description,
     f"""<section class="hero"><div>{nav}<h1>Floors and renovations for the properties you manage or sell</h1><p>One contractor for a single suite floor, a bathroom or a whole renovation, from Vancouver to Chilliwack.</p><div class="cta"><a class="btn big go" href="#quote">Send us a job</a><a class="line" href="tel:+17789567287">Call (778) 956-7287</a></div></div>{img(1, photo, lazy=False, alt=TILES[photo][2])}</section>
"""
     + job("For property and strata managers", [
         "Inside the suites, we replace [floors](services/flooring) and renovate [bathrooms](services/bathroom-renovations) and [kitchens](services/kitchen-renovations). In the shared parts of a building, we work on stairs, hallways, lobbies, common rooms and amenity rooms.",
         "You can hire us for one floor in one suite, or for a [commercial renovation](services/commercial-renovations) with drawings, permit help and the build in one plan."],
         [("common-room-vinyl-plank-floor-lower-mainland-bc", "Common room, vinyl plank"), ("commercial-carpet-stairs-black-nosing", "Carpeted stairs with black edges"), ("office-hallway-carpet-tile-glass-partitions", "Office hallway, carpet tile")])
     + job("For realtors", [
         "Before a listing, we can replace a worn floor or redo a tired bathroom or kitchen. After a sale, we can renovate for the buyers once they have the keys.",
         "The visit and the estimate are free, so you and your client can see the cost before you decide what is worth doing."],
         [("condo-vinyl-plank-floor-city-view-surrey", "Vinyl plank condo, Surrey"), ("black-marble-look-bathroom-double-vanity", "Long double vanity, Burnaby"), ("walk-in-shower-lit-niche-marble-look-tile", "Shower with a lit niche, Langley")])
     + job("Everyone can see it before they approve it", [
         "Owners, councils and sellers rarely read a floor plan the same way. We draw the renovation and show it in 3D first, so they can all look at the same picture and ask for changes before anything is built.",
         "This Surrey kitchen shows how it goes, from the old room to the design to the finished one."],
         [("kitchen-before-renovation", "Before"), ("kitchen-renovation-3d-design", "3D design"), ("kitchen-renovation-white-island", "Finished")])
     + f"""<section class="band facts"><h2>For your files</h2><dl><div><dt>Insured</dt><dd>When you hire us, you hire an insured company.</dd></div><div><dt>WorkSafeBC coverage</dt><dd>WorkSafeBC insures workers who are hurt on the job in BC. We have that coverage.</dd></div><div><dt>Up to 2 years of warranty</dt><dd>On our installation. Terms and conditions apply when the materials aren't from us or our partner supplier. The manufacturer's warranty is separate, and your exact warranty is written in the contract you sign.</dd></div></dl><p class="papers">Does your building or brokerage need proof of insurance or WorkSafeBC coverage? Ask us when you send the job.</p></section>
<section class="band split asked"><div><h2>Where we work</h2><p class="lede">{cities(1)}.</p><p>Choose a linked city to see photos of our work there.</p></div><div><h2>What we do</h2><ul class="others">{"".join(f'<li><a href="{link(1, "services/" + x)}">{e(SERVICE[x]["name"])}</a></li>' for x in PRO_SERVICES)}</ul></div></section>
<section class="book band">
<div class="bookhead"><h2>Send us a job</h2><p class="lede">Tell us about the property. We'll contact you to set up a visit.</p></div>
{job_form}
<div class="after"><h2>How a job works</h2>
<ol><li><b>Send the address and photos</b><span>Use the form, or call us.</span></li><li><b>We visit</b><span>We look at the space and talk through what you need.</span></li><li><b>You get an estimate</b><span>The visit and the estimate are free.</span></li><li><b>You approve it</b><span>Nothing starts before you say yes.</span></li><li><b>We do the work</b><span>One team, from start to finish.</span></li></ol>
<p>Rather talk? Call <a href="tel:+17789567287">(778) 956-7287</a>, Monday to Friday, 8:00 am to 5:00 pm, or email <a href="mailto:mark@sahig.ca">mark@sahig.ca</a>.</p></div>
</section>
<script type="module" src="../quote.js"></script>""",
     [{"@type": "Service", "@id": f"{SITE}/{path}#service", "name": "Floors and renovations for property managers and realtors", "description": description, "url": f"{SITE}/{path}", "image": f"{SITE}/portfolio/{photo}.webp", "provider": {"@id": f"{SITE}/#business"},
       "serviceType": [SERVICE[x]["name"] for x in PRO_SERVICES], "areaServed": CITIES, "audience": [{"@type": "Audience", "audienceType": x} for x in ("Property managers", "Strata managers", "Landlords", "Realtors")]}, trail, BUSINESS], photo, ask=False)

# privacy: say only what the site and lead center really do (lib/app.js, lib/leads.js)
nav, trail = crumbs(1, [("Privacy", "privacy")])
page("privacy", "Privacy | Sahig Design and Construction", "What happens to the name, phone number, email and project details you send through sahig.ca, who sees them, and how to ask us about them.",
     f"""<div class="title band">{nav}<h1>Your privacy</h1><p class="lede">You send us your details so we can answer you. This page says what we collect and who sees it.</p><p class="when">Last updated January 1, 2027</p></div>
<section class="band plain"><div class="text">
<h2>What you send us</h2><p>The estimate form asks for your name, phone number, email address, the kind of space, the work you need, how you like to be reached, and anything you write about the project.</p><p>The form on our Sahig Delivery, Moving and Garbage Disposal website sends here too. It asks for your name, phone number, the service, and if you wish your email address, the places to pick up from and deliver to, and a day.</p><p>You can also add up to 6 photos. Your browser removes the hidden location data from them before they are sent.</p>
<h2>What we use it for</h2><p>We use it to contact you, arrange a visit, prepare your estimate and plan the work. We don't sell it.</p><p>After you send a request, we may send you one automatic email to say it arrived. When you use the form, the website keeps your internet address for up to a day to block spam.</p>
<h2>Who sees it</h2><p>Our office sees every request. We may pass yours to the project manager who will look after your job, by email, with your photos. The photos have no public link. Only people signed in to our lead center can open them there.</p><p>Three companies handle the information for us:</p>
<ul><li><strong>Supabase</strong> stores the requests and photos.</li><li><strong>Resend</strong> delivers the emails about them.</li><li><strong>Hostinger</strong> runs the website.</li></ul><p>They may keep information on computers outside Canada.</p>
<h2>How long we keep it</h2><p>We keep your request and photos for up to 2 years after our last contact with you. You can ask us to remove them sooner.</p>
<h2>When you only visit</h2><p>We have no advertising or visitor tracking on this website, and we don't set cookies for visitors.</p><p>The lettering and the map come from Google. Your browser asks Google for them, so Google receives your internet address. <a href="https://policies.google.com/privacy">Google's privacy policy</a> explains what it does with it.</p>
<h2>Your choices</h2><p>You can ask to see the information we hold about you, ask us to correct it, or ask us to remove it. Email <a href="mailto:admin@sahig.ca">admin@sahig.ca</a> or call <a href="tel:+17789567287">(778) 956-7287</a>.</p><p>If you'd rather not use the form, you can call us instead.</p><p>If you are not happy with our answer, you can contact the <a href="https://www.oipc.bc.ca/">Office of the Information and Privacy Commissioner for British Columbia</a>.</p>
<h2>Who we are</h2><p>Sahig Floors and More Ltd., operating as {NAME}<br>31053 Peardonville Rd, Abbotsford, BC V2T 6K7</p>
</div></section>""", [trail, BUSINESS])

if not PREVIEW:
    rows = [(f"{SITE}/", UPDATED)] + sorted(PAGES)
    (ROOT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(f"  <url><loc>{u}</loc><lastmod>{d}</lastmod></url>\n" for u, d in rows) + "</urlset>\n", encoding="utf-8", newline="\n")
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n", encoding="utf-8", newline="\n")
print(len(PAGES), "pages")
