"""Build the standalone a-Shell script from the same game and UI used on desktop."""
from pathlib import Path
from io import BytesIO
from base64 import b64encode
from zipfile import ZipFile, ZIP_DEFLATED
from bundle import bundle
import sys

here = Path(__file__).resolve().parent
root = here.parent
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent
out.mkdir(parents=True, exist_ok=True)


buffer = BytesIO()
with ZipFile(buffer, "w", ZIP_DEFLATED) as archive:
    for path in sorted((root/"public").rglob("*")):
        if path.is_file():
            archive.write(path, path.relative_to(root/"public").as_posix())
    archive.writestr("host.js", bundle(here/"host.js"))
    archive.write(root/"vendor/QRCode/LICENSE", "licenses/QRCode.txt")
    archive.write(root/"vendor/OFL.txt", "licenses/OFL.txt")

launcher = (here/"launch.py").read_text(encoding="utf8")
b64 = b64encode(buffer.getvalue()).decode("ascii")
payload = "\n".join(b64[i:i+100] for i in range(0,len(b64),100))
target = out/"avalon.py"
target.write_text(launcher.replace("# EMBEDDED_DATA",payload), encoding="utf8")
with ZipFile(out/"avalon.zip","w",ZIP_DEFLATED) as archive:
    archive.write(target,"avalon.py")
print(target, target.stat().st_size)
