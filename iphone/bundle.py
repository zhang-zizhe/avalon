from pathlib import Path
import json

here = Path(__file__).resolve().parent
root = here.parent

def bundle(template):
    paths = {f"./{p.stem}": p for p in sorted((root/"vendor/QRCode").glob("*.js"))}
    paths["./vendor/QRCode"] = paths.pop("./index")
    paths.update({f"./{x}": root/(x+".js") for x in ("public/data", "public/en", "game", "recovery", "rooms")})
    code = []
    for key, path in paths.items():
        code.append("modules[%s] = function(require,module){\n%s\n};" %
                    (json.dumps(key), "\n".join(line.rstrip() for line in path.read_text(encoding="utf8").splitlines())))
    return template.read_text(encoding="utf8").replace("// BUNDLED_MODULES", "\n".join(code))
