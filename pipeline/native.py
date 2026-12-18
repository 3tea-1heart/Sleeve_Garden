"""Build the portable Windows and signed Android clients from a relative Vite build."""
import hashlib
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import zipfile

from PIL import Image, ImageDraw

from .catalog import ROOT, WORK, read, validate

DIST = ROOT / "app/dist"
OUT = WORK / "releases"
SOURCE = ROOT / "native"


def icon(path):
    logo = Image.new("RGBA", (512, 512))
    for angle in range(0, 360, 30):
        petal = Image.new("RGBA", logo.size)
        ImageDraw.Draw(petal).ellipse((202, 6, 310, 246), fill="#f04923")
        logo.alpha_composite(petal.rotate(angle + 24, Image.Resampling.BICUBIC))
    draw = ImageDraw.Draw(logo)
    draw.ellipse((180,180,332,332),fill="#f04923")
    draw.ellipse((210,210,302,302),fill="#faf9f4")
    logo.resize((192,192),Image.Resampling.LANCZOS).save(path / "garden.png")
    logo.save(path / "garden.ico")


def stage(path):
    doc = read(DIST / "catalog.json")
    validate(doc)
    if doc["mode"] != "public" or 'src="./assets/' not in (DIST / "index.html").read_text("utf8"):
        raise ValueError("build with PAGES_BASE=./")
    names = ["index.html", "catalog.json", "NOTICES.txt"]
    names.extend("assets/" + f.name for f in (DIST / "assets").iterdir()
                 if f.suffix in (".svg",".js",".css"))
    for r in doc["releases"]:
        if r["usage"]:
            a = r["usage"]["artwork"]
            if hashlib.sha256((DIST / a["src"]).read_bytes()).hexdigest() != a["sha256"]:
                raise ValueError("invalid cover")
            names.append(a["src"])
    with zipfile.ZipFile(path / "site.zip","w",zipfile.ZIP_DEFLATED) as z:
        for name in sorted(set(names)):
            src = DIST / name
            if not src.resolve().is_relative_to(DIST.resolve()):
                raise ValueError("unexpected path")
            z.write(src, name)
    with zipfile.ZipFile(path / "site.zip") as packaged:
        packaged.extractall(path / "site")


def windows(path):
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    exe = path / "Sleeve-Garden.exe"
    subprocess.run([csc, "/nologo", "/target:winexe", "/optimize+", "/codepage:65001",
                    "/reference:System.IO.Compression.dll", "/win32icon:garden.ico",
                    "/resource:site.zip,site.zip", "/out:" + str(exe),
                    SOURCE / "windows/Garden.cs"], cwd=path, env=dict(os.environ, LIB=""), check=True)
    subprocess.run([exe, "--test"], check=True, timeout=45)
    exe.replace(OUT / exe.name)


def android(path):
    jdk = Path(os.environ["JAVA_HOME"]) / "bin"
    tools = Path(os.environ["SG_BUILD_TOOLS"]).resolve()
    api = Path(os.environ["SG_ANDROID_JAR"]).resolve()
    keys = WORK / "signing"
    keys.mkdir(exist_ok=True)
    key = keys / "sleeve.p12"
    pw = keys / "local.password"
    if not pw.exists() and not key.exists():
        pw.write_text(secrets.token_hex(32), encoding="ascii")
    env = dict(os.environ, SG_PASSWORD=pw.read_text("ascii").strip())
    def run(*args):
        subprocess.run(args, check=True, cwd=path, env=env)
    if not key.exists():
        run(jdk / "keytool.exe", "-genkeypair", "-storetype", "PKCS12", "-keystore", key,
            "-storepass:env", "SG_PASSWORD", "-alias","garden", "-keyalg","RSA", "-keysize","3072",
            "-validity","10000", "-dname","CN=Sleeve Garden")
    res = path / "res/drawable"
    res.mkdir(parents=True)
    (path / "garden.png").replace(res / "garden.png")
    src = SOURCE / "android"
    run(tools/"aapt.exe","package","-f","-M",src/"AndroidManifest.xml","-S","res",
        "-I",api,"-A","site","-F","raw.apk")
    run(jdk/"javac.exe","-encoding","UTF-8","-source","8","-target","8","-bootclasspath",str(tools/"core-lambda-stubs.jar")+os.pathsep+str(api),
        "-d","classes",src/"Garden.java")
    run(jdk/"java.exe","-cp",tools/"lib/d8.jar","com.android.tools.r8.D8","--lib",api,
        "--min-api","26","--output",".",*sorted((path/"classes").rglob("*.class")))
    with zipfile.ZipFile(path/"raw.apk","a",zipfile.ZIP_DEFLATED) as apk:
        apk.write(path/"classes.dex","classes.dex")
    run(tools/"zipalign.exe","-f","4","raw.apk","aligned.apk")
    sign = [jdk/"java.exe","-jar",tools/"lib/apksigner.jar"]
    apk = path / "Sleeve-Garden.apk"
    run(*sign,"sign","--ks",key,"--ks-pass","env:SG_PASSWORD","--out",apk,"aligned.apk")
    run(*sign,"verify","--verbose",apk)
    run(tools/"zipalign.exe","-c","4",apk)
    with zipfile.ZipFile(apk) as z, zipfile.ZipFile(path/"site.zip") as site:
        if z.testzip() or any(z.read("assets/"+name)!=site.read(name) for name in site.namelist()):
            raise ValueError("APK assets mismatch")
    apk.replace(OUT / apk.name)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        folder = Path(tmp)
        stage(folder)
        icon(folder)
        windows(folder)
        android(folder)
    for name in ["Sleeve-Garden.exe","Sleeve-Garden.apk"]:
        buf = (OUT / name).read_bytes()
        print(name,len(buf),hashlib.sha256(buf).hexdigest())
