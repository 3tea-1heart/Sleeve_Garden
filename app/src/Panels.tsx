import { useRef, useEffect, useState, type ReactNode } from "react";
import {
  X,
  Heart,
  ArrowUpRight,
  Download,
  Upload,
  ImagePlus,
  ChevronLeft,
  ChevronRight,
  Star,
  Disc3,
  Dices,
  Trash2,
} from "lucide-react";
import { licenses, type VisualFeature } from "./model";
import {
  db,
  download,
  backup,
  checkImage,
  localAlbum,
  type Backup,
  type CollectionEntry,
} from "./library";
import type { Tile } from "./gallery";
import s from "./style.module.css";

export const failure =
  "写入失败。请检查浏览器是否允许站点存储，或空间是否充足。";
export function Dialog({
  children,
  close,
  title,
  wide = false,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={wide ? s.wide : s.small}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className={s.panel}>
        <button className={s.close} aria-label="关闭" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}

export function Cover({
  tile,
  large = false,
}: {
  tile: Tile;
  large?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  if (broken || !tile.image)
    return (
      <span className={s.missing}>
        <Disc3 size={52} />
        {broken ? "封面加载失败" : "暂无可展示封面"}
      </span>
    );
  return (
    <img
      loading={large ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      src={tile.image}
      alt={tile.title + " 封面"}
      onError={() => setBroken(true)}
    />
  );
}
type DetailProps = {
  tile: Tile;
  entry: CollectionEntry;
  feature?: VisualFeature;
  related: Tile[];
  open: (t: Tile) => void;
  close: () => void;
  move: (step: number) => void;
  canMove: boolean;
  random: boolean;
  toggle: () => Promise<void>;
};
export function Detail({
  tile,
  entry,
  feature,
  related,
  close,
  open,
  move,
  canMove,
  random,
  toggle,
}: DetailProps) {
  const r = tile.record;
  const art = r?.usage?.artwork;
  const [rating, setRating] = useState(entry.rating);
  const [note, setNote] = useState(entry.note);
  const [tags, setTags] = useState(entry.tags.join("，"));
  const [message, setMessage] = useState("");
  const [dirty, change] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const guard = (cb: () => void) => {
    if (!dirty || confirm("有未保存的修改，确定放弃吗？")) cb();
  };
  const modified = () => {
    change(true);
    setMessage("");
  };
  const search = encodeURIComponent(tile.artist + " " + tile.title);
  const save = async () => {
    const list = [
      ...new Set(
        tags
          .split(/[,，、]/)
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ];
    if (list.length > 30 || list.some((t) => t.length > 40)) {
      setMessage("标签最多 30 个，每个最多 40 字");
      return;
    }
    try {
      await db.edit(tile.id, { rating, note, tags: list });
      setMessage("已保存到本机");
      change(false);
    } catch {
      setMessage(failure);
    }
  };
  return (
    <Dialog title="专辑档案" close={() => guard(close)} wide>
      <div className={s.detail}>
        <div className={s.artSide}>
          <div className={s.largeArt}>
            <Cover large tile={tile} />
          </div>
          <div className={s.arrows}>
            <button
              disabled={!canMove}
              aria-label="上一张"
              onClick={() => guard(() => move(-1))}
            >
              <ChevronLeft />
            </button>
            {random ? (
              <button disabled={!canMove} onClick={() => guard(() => move(0))}>
                <Dices />
                再发现一张
              </button>
            ) : (
              <span>{r ? "SLEEVE GARDEN" : "本地导入"}</span>
            )}
            <button
              disabled={!canMove}
              aria-label="下一张"
              onClick={() => guard(() => move(1))}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <section className={s.info}>
          <p className={s.kicker}>
            {[
              r?.date || tile.year || "年份未知",
              r?.genre,
              r?.country,
              r?.edition,
            ]
              .filter(Boolean)
              .join("   /   ")}
          </p>
          <h2>{tile.title}</h2>
          <p className={s.artist}>{tile.artist || "未填写音乐人"}</p>
          <div className={s.links}>
            <button
              className={s.primary}
              aria-pressed={entry.saved}
              onClick={() => toggle().catch(() => setError(failure))}
            >
              <Heart fill={entry.saved ? "currentColor" : "none"} />
              {entry.saved ? "已收藏" : "加入收藏"}
            </button>
            <a
              target="_blank"
              rel="noreferrer"
              href={"https://music.apple.com/us/search?term=" + search}
            >
              Apple Music 搜索
              <ArrowUpRight />
            </a>
            <a
              target="_blank"
              rel="noreferrer"
              href={"https://music.youtube.com/search?q=" + search}
            >
              YouTube Music
              <ArrowUpRight />
            </a>
          </div>
          {error && <p role="alert">{error}</p>}
          {related.length > 0 && (
            <div className={s.related}>
              同组其他版本{" "}
              {related.map((t) => (
                <button key={t.id} onClick={() => guard(() => open(t))}>
                  {t.year} · {t.record?.country} <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
          {feature && (
            <div className={s.feature}>
              <span>色彩 · {feature.algorithmVersion}</span>
              <span className={s.swatches}>
                {feature.dominant.map((d) => (
                  <i
                    key={d.hex}
                    style={{ background: d.hex }}
                    title={`${d.hex} · ${Math.round(d.fraction * 100)}%`}
                  />
                ))}
              </span>
              <small>
                色相 {Math.round(feature.avg.h * 360)}° · 饱和度{" "}
                {Math.round(feature.avg.s * 100)}% · 明度{" "}
                {Math.round(feature.avg.v * 100)}%
              </small>
            </div>
          )}
          <div className={s.credits}>
            {art && (
              <div>
                {art.creator ? "封面　" + art.creator.name : "未单列美术作者"}
                {art.attribution && " · 发行署名　" + art.attribution} ·{" "}
                <a href={art.source.url} target="_blank" rel="noreferrer">
                  图源与署名
                </a>{" "}
                ·{" "}
                <a
                  href={licenses[art.license]}
                  target="_blank"
                  rel="noreferrer"
                >
                  {art.license}
                </a>
              </div>
            )}
            {r?.remote && (
              <div>
                封面　
                <a href={r.remote.source.url} target="_blank" rel="noreferrer">
                  Cover Art Archive
                </a>
                　·　远程预览 · 未核实图片授权
              </div>
            )}
            {r ? (
              <div>
                <a href={r.source.url} target="_blank" rel="noreferrer">
                  {r.source.url.startsWith("https://musicbrainz.org/release/")
                    ? "MusicBrainz 发行版本"
                    : r.remote
                      ? "MusicBrainz 发行组"
                      : "发行资料"}
                </a>
                {r.group.mbid && !r.remote && (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href={
                        "https://musicbrainz.org/release-group/" + r.group.mbid
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      发行组
                    </a>
                  </>
                )}{" "}
                · 核对于 {r.source.fetched}
                {r.mbid && <div><a href={"https://musicbrainz.org/release/" + r.mbid} target="_blank" rel="noreferrer">发行 MBID　{r.mbid}</a></div>}
                {r.remote && <div>发行组 MBID　{r.group.mbid}</div>}
              </div>
            ) : (
              <span>本机私藏 · 不会上传图片</span>
            )}
          </div>
          <div className={s.rating}>
            封面评分
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                aria-label={n + " 星"}
                aria-pressed={rating >= n}
                onClick={() => {
                  setRating(n === rating ? 0 : n);
                  modified();
                }}
              >
                <Star fill={rating >= n ? "currentColor" : "none"} />
              </button>
            ))}
          </div>
          <label>
            标签
            <input
              type="text"
              value={tags}
              placeholder="用逗号分隔"
              onChange={(e) => {
                setTags(e.target.value);
                modified();
              }}
            />
          </label>
          <label>
            私人笔记
            <textarea
              maxLength={4000}
              rows={3}
              value={note}
              placeholder="这张封面让你想起了什么？"
              onChange={(e) => {
                setNote(e.target.value);
                modified();
              }}
            />
          </label>
          <div className={s.actions}>
            <button className={s.primary} disabled={!dirty} onClick={save}>
              保存记录
            </button>
            <span role="status">{message}</span>
            {!r && (
              <button
                className={s.remove}
                onClick={() => {
                  if (!deleting) {
                    setDeleting(true);
                    return;
                  }
                  db.removeLocal(tile.id)
                    .then(close)
                    .catch(() => setError(failure));
                }}
              >
                <Trash2 />
                {deleting ? "确认移除图片与笔记" : "移除"}
              </button>
            )}
          </div>
        </section>
      </div>
    </Dialog>
  );
}

export function DataPanel({
  close,
  done,
}: {
  close: () => void;
  done: (id?: string) => void;
}) {
  const [pending, setPending] = useState<Backup>();
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function attempt(fn: () => Promise<void>, msg: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch {
      setError(msg);
    } finally {
      setBusy(false);
    }
  }
  const read = async (file: File) => {
    setImage("");
    if (file.size > 4 * 1024 * 1024) throw Error();
    const reader = new FileReader();
    const src = await new Promise<string>((ok, fail) => {
      reader.onload = () => ok(reader.result as string);
      reader.onerror = fail;
      reader.readAsDataURL(file);
    });
    await checkImage(src);
    setImage(src);
  };
  return (
    <Dialog title="本地资料" close={close}>
      <section className={s.data}>
        <h2>本地资料</h2>
        <p>
          收藏、笔记和导入的图片只保存在这个浏览器。更换设备或清理站点数据前，请先备份。
        </p>
        <div className={s.actions}>
          <button
            className={s.primary}
            disabled={busy}
            onClick={() =>
              attempt(async () => download(await db.dump()), "无法读取本地收藏")
            }
          >
            <Download />
            导出备份
          </button>
          <label className={s.file}>
            <Upload />
            导入备份
            <input
              disabled={busy}
              type="file"
              aria-label="导入备份"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setPending(undefined);
                attempt(async () => {
                  const b = backup.parse(JSON.parse(await file.text()));
                  for (const a of b.albums) await checkImage(a.image);
                  setPending(b);
                }, "备份格式或图片无效，未修改本机数据。");
              }}
            />
          </label>
        </div>
        {pending && (
          <div className={s.confirm}>
            含 {pending.entries.length} 条记录、{pending.albums.length}{" "}
            张本地图片、{pending.judgments?.length ?? 0} 次对决、{pending.exhibitions?.length ?? 0} 个展厅。同一 ID 的数据会被覆盖，其他数据保留。
            <div className={s.actions}>
              <button
                disabled={busy}
                className={s.primary}
                onClick={() =>
                  attempt(async () => {
                    await db.restore(pending);
                    done();
                  }, failure)
                }
              >
                确认合并
              </button>
              <button onClick={() => setPending(undefined)}>取消</button>
            </div>
          </div>
        )}
        <hr />
        <h3>添加本地封面</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            attempt(async () => {
              const a = localAlbum.parse({
                id: "local-" + crypto.randomUUID(),
                title: form.get("title"),
                artist: form.get("artist"),
                year: form.get("year"),
                image,
              });
              await db.albums.add(a);
              done(a.id);
            }, "添加失败，请检查标题、图片格式和本地存储空间。");
          }}
        >
          <label className={s.pick}>
            {image ? <img alt="图片预览" src={image} /> : <ImagePlus />}
            {image ? "更换图片" : "选择图片 · JPG / PNG / WebP，最多 4 MB"}
            <input
              type="file"
              aria-label="本地封面文件"
              accept="image/jpeg,image/webp,image/png"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  attempt(
                    () => read(f),
                    "请选择 4 MB 内、2500 万像素以内的有效图片。",
                  );
              }}
            />
          </label>
          <label>
            专辑名
            <input required name="title" maxLength={200} />
          </label>
          <div className={s.pair}>
            <label>
              音乐人
              <input name="artist" maxLength={200} />
            </label>
            <label>
              年份
              <input
                name="year"
                pattern="[0-9]{4}"
                inputMode="numeric"
                placeholder="可留空"
              />
            </label>
          </div>
          <button className={s.primary} disabled={!image || busy}>
            添加到画廊
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
    </Dialog>
  );
}
