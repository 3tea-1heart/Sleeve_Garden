"""Run after the relative-path Vite production build."""
from zipfile import ZIP_DEFLATED, ZipFile

from .catalog import ROOT, WORK, digest, read, validate


def package():
    dist = ROOT / "app/dist"
    doc = read(dist / "catalog.json")
    validate(doc)
    if doc["mode"] != "public" or 'src="./assets/' not in (dist / "index.html").read_text("utf8"):
        raise ValueError("build with PAGES_BASE=./ for the portable preview")
    if (dist / "catalog.json").read_bytes() != (WORK / "public/catalog.json").read_bytes():
        raise ValueError("outdated production build")
    target = WORK / "releases/Sleeve-Garden-preview.zip"
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".tmp")
    with ZipFile(tmp, "w", compression=ZIP_DEFLATED) as archive:
        for name in ("index.html", "NOTICES.txt", "catalog.json"):
            archive.write(dist / name, "site/" + name)
        for path in sorted((dist / "assets").iterdir()):
            if path.suffix not in (".css", ".js", ".svg") or path.is_symlink():
                raise ValueError("unexpected asset")
            archive.write(path, "site/assets/" + path.name)
        included = set()
        for row in doc["releases"]:
            if row["usage"]:
                art = row["usage"]["artwork"]
                buf = (dist / art["src"]).read_bytes()
                if digest(buf) != art["sha256"]:
                    raise ValueError("artwork checksum mismatch")
                if art["src"] not in included:
                    archive.writestr("site/" + art["src"], buf)
                    included.add(art["src"])
        archive.write(ROOT / "app/scripts/preview.cjs", "preview.cjs")
        archive.writestr("Start-Garden.cmd", '@echo off\r\ncd /d "%~dp0"\r\nnode preview.cjs\r\nif errorlevel 1 pause\r\n')
        archive.writestr("使用说明.txt", "先解压。需要 Node.js 24，Windows 双击 Start-Garden.cmd，其他系统运行 node preview.cjs。"
                         "如已有服务占用 5173，请先关闭旧服务。浏览器地址 http://127.0.0.1:5173/ 。"
                         f"共 {len(doc['releases'])} 条记录，包含 {len(included)} 个本地封面文件。"
                         "远程预览需要联网，未核实逐图许可。仅供非商业试用。署名见 site/NOTICES.txt。"
                         "收藏保存在浏览器中，换设备前请先从导入与备份导出 JSON。")
    with ZipFile(tmp) as archive:
        if archive.testzip():
            raise ValueError("archive integrity failure")
    tmp.replace(target)
    print(target, digest(target.read_bytes()))


if __name__ == "__main__":
    package()
