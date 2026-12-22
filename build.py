"""Rebuild the portable game with only the Python standard library."""
from pathlib import Path
from base64 import b64encode

BASE = Path(__file__).resolve().parent


def read(path):
    return (BASE / path).read_text(encoding="utf-8")


def build():
    # Keep the MIT license and the complete UMD library. Omit the legacy build
    # notice (a comma expression on line one) and retain the IIFE expression.
    library = read("vendor/three.min.js")
    if library.startswith("console.warn("):
        library = "void " + library.split("\n", 1)[1]
    scripts = ["audio", "optics", "effects", "planets", "ship", "game"]
    code = ";\n".join(read(f"src/{name}.js") for name in scripts)
    assert "</script" not in (library + code).lower()
    score = b64encode((BASE / "music/loop.mp3").read_bytes()).decode("ascii")
    markup = (
        '<!-- 余晖 · Afterlight. Piano and organ samples from VCSL, organ recorded by '
        'Simon Dalzell (Ivy Audio). Strings from VSCO 2 CE. Versilian Studios, CC0. -->\n'
        '<script type="application/octet-stream" id="afterlight">' + score + '</script>\n'
        "<script>/*\n" + read("vendor/LICENSE") + "*/\n" + library + "</script>\n"
        '<script>\n"use strict";\n' + code + "\n</script>"
    )
    html = read("src/frame.html").replace("<!--JS-->", markup)
    payload = html.encode("utf-8")
    pages = BASE / "docs"
    pages.mkdir(exist_ok=True)
    (pages / ".nojekyll").touch()
    for output in [BASE / "视界之外.html", pages / "index.html"]:
        output.write_bytes(payload)
        print(output.relative_to(BASE), len(payload))


if __name__ == "__main__":
    build()
