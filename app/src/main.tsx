import {
  useState,
  useEffect,
  useRef,
  useMemo,
  type CSSProperties,
} from "react";
import { createRoot } from "react-dom/client";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Moon,
  Sun,
  Heart,
  Shuffle,
  Search,
  Dices,
  Scan,
  Type,
  Maximize2,
  Minimize2,
  ChevronDown,
  SlidersHorizontal,
  X,
  Plus,
  Grid2X2,
  Grid3X3,
  ArrowUp,
  Palette,
  Swords,
} from "lucide-react";
import { catalog, type Release, type VisualFeature } from "./model";
import { colorDistance, hexToHsv, hsvToHex, rankByColor, sortByHue } from "./colors";
import { blank, db } from "./library";
import { Rooms } from "./Rooms";
import { CoverGolf } from "./CoverGolf";
import { Duel } from "./Duel";
import {
  select,
  filters,
  decade,
  shuffle,
  toTile,
  localTile,
  type Tile,
} from "./gallery";
import { Cover, Detail, DataPanel, failure } from "./Panels";
import mark from "./mark.svg";
import s from "./style.module.css";

const randomInt = () => crypto.getRandomValues(new Uint32Array(1))[0];
const PAGE_SIZE = 80;
const unique = (a: (string | null | undefined)[]) =>
  [...new Set(a.filter((v): v is string => !!v))].sort();
function App() {
  const [records, setRecords] = useState<Release[]>();
  const [features, setFeatures] = useState<VisualFeature[]>([]);
  const [offline, setOffline] = useState(false);
  const [colorView, setColorView] = useState(false);
  const [golf, setGolf] = useState(false);
  const [rooms, setRooms] = useState(false);
  const [duel, setDuel] = useState(false);
  const [target, setTarget] = useState<{ h: number; s: number; v: number }>();
  const [error, setError] = useState("");
  const [f, filter] = useState(filters);
  const [seed, setSeed] = useState<number>();
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("sg-theme") === "dark";
    } catch {
      return false;
    }
  });
  const [pure, immerse] = useState(false);
  const [hide, setHide] = useState(false);
  const [density, size] = useState(2);
  const [detail, inspect] = useState<Tile>();
  const [random, discovery] = useState(false);
  const [data, manage] = useState(false);
  const [options, expand] = useState(false);
  const [notice, notify] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const library = useLiveQuery(async () => {
    try {
      return {
        entries: await db.entries.toArray(),
        albums: await db.albums.toArray(),
        judgments: await db.judgments.toArray(),
        ok: true,
      };
    } catch {
      return { entries: [], albums: [], judgments: [], ok: false };
    }
  }, []);
  useEffect(() => {
    fetch(import.meta.env.BASE_URL + "catalog.json")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((body) => {
        const parsed = catalog.parse(body);
        if (parsed.mode !== "public") throw Error();
        setRecords(parsed.releases);
        setFeatures(parsed.features ?? []);
      })
      .catch(() => {
        setError("公共目录读取失败，请检查网络或重新生成目录。");
        setRecords([]);
      });
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("sg-theme", dark ? "dark" : "light");
    } catch {
      /* Session-only theme. */
    }
  }, [dark]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (data || detail || rooms || golf) return;
      if (e.key === "Escape") {
        immerse(false);
        expand(false);
        search.current?.blur();
      }
      if ((e.target as Element)?.matches("input,select,textarea")) return;
      if (e.key === "/" && !pure) {
        e.preventDefault();
        search.current?.focus();
      }
    }
    function outside(e: PointerEvent) {
      if (!panel.current?.contains(e.target as Node)) expand(false);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, [data, detail, pure, rooms, golf]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(""), 2400);
      return () => clearTimeout(t);
    }
  }, [notice]);
  const entries = useMemo(
    () => new Map(library?.entries.map((e) => [e.id, e])),
    [library],
  );
  const tiles = useMemo(
    () => [
      ...(library?.albums.map(localTile) ?? []),
      ...(records ?? []).map(toTile),
    ],
    [library?.albums, records],
  );
  const filtered = useMemo(
    () => select(offline ? tiles.filter(t => !t.record?.remote) : tiles, entries, f),
    [tiles, entries, f, offline],
  );
  const visible = useMemo(
    () => (seed === undefined ? filtered : shuffle(filtered, seed)),
    [filtered, seed],
  );
  const featureMap = useMemo(
    () => new Map(features.map((x) => [x.artworkId, x])),
    [features],
  );
  const ordered = useMemo(() => {
    const feat = (t: Tile) =>
      t.record?.usage ? featureMap.get(t.record.usage.artwork.id) : undefined;
    if (!colorView) return visible;
    const colored = visible.filter((t) => feat(t));
    if (target)
      return rankByColor(colored, (t) => {
        const x = feat(t);
        return x ? colorDistance(x, target) : Number.POSITIVE_INFINITY;
      });
    return sortByHue(colored, (t) => feat(t)?.avg.h);
  }, [colorView, visible, target, featureMap]);
  const [nearOnly,setNearOnly] = useState(false);
  const shown = colorView && target && nearOnly ? ordered.slice(0,12) : ordered;
  const saved = tiles.filter((t) => entries.get(t.id)?.saved).length;
  const pageCount = Math.ceil(shown.length / PAGE_SIZE);
  const page = Math.max(0, Math.min(pageIndex, pageCount - 1));
  useEffect(() => setPageIndex(0), [f, seed, colorView, target, offline, nearOnly]);
  function turnPage(index: number) {
    setPageIndex(index);
    window.scrollTo(0, 0);
  }
  const fine = [f.decade, f.genre, f.tag].filter(Boolean);
  const active = !!(f.query || fine.length);
  const cols = [3, 4, 5, 6, 8][density];
  const genres = unique(tiles.map((t) => t.record?.genre));
  const decades = unique(tiles.map((t) => decade(t.year)));
  const tags = unique([
    ...(library?.entries.flatMap((e) => e.tags) ?? []),
    f.tag,
  ]);
  const toggle = async (id: string) => {
    await db.edit(id, { saved: !entries.get(id)?.saved });
  };
  function show(t: Tile, discover = false) {
    inspect(t);
    discovery(discover);
    expand(false);
  }
  function move(step: number) {
    const i = shown.findIndex((t) => t.id === detail?.id);
    const next = step
      ? shown[
          i < 0
            ? step > 0
              ? 0
              : shown.length - 1
            : (i + step + shown.length) % shown.length
        ]
      : shuffle(
          shown.filter((t) => t.id !== detail?.id),
          randomInt(),
        )[0];
    if (next) show(next, step === 0 || (!!detail && random));
  }
  function reset(onlySaved = false) {
    setOffline(false);
    setNearOnly(false);
    setTarget(undefined);
    filter({ ...filters, onlySaved });
    setSeed(undefined);
    setDuel(false);
    setColorView(false);
    expand(false);
  }
  const choose = (
    field: "decade" | "genre" | "tag",
    title: string,
    values: string[],
  ) => (
    <label>
      {title}
      <select
        aria-label={title}
        value={f[field]}
        onChange={(e) => filter({ ...f, [field]: e.target.value })}
      >
        <option value="">全部</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {field === "decade" ? v + " 年代" : v}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <main className={pure ? s.pure : s.page}>
      {!pure ? (
        <>
          <header>
            <button
              className={s.brand}
              onClick={() => reset()}
              title="唱片封面的分岔花园"
            >
              <img src={mark} alt="" />
              Sleeve Garden
            </button>
            <nav>
              <button aria-pressed={!f.onlySaved && !colorView && !duel} onClick={() => reset()}>
                画廊<sup>{tiles.length}</sup>
              </button>
              <button aria-pressed={f.onlySaved && !colorView && !duel} onClick={() => reset(true)}>
                我的收藏<sup>{saved}</sup>
              </button>
              <button
                aria-pressed={colorView}
                onClick={() => {
                  setColorView(!colorView);
                  setDuel(false);
                  expand(false);
                }}
              >
                <Palette />
                色彩
              </button>
              <button
                aria-pressed={duel}
                onClick={() => {
                  setDuel(!duel);
                  setColorView(false);
                  expand(false);
                }}
              >
                <Swords />
                对决
              </button>
              <button onClick={() => setRooms(true)}>展厅</button>
              <button disabled={!shown.length} onClick={() => move(0)}>
                <Dices />
                随机发现
              </button>
            </nav>
            <div className={s.tools}>
              <button className={s.add} onClick={() => manage(true)}>
                <Plus />
                导入与备份
              </button>
              <button
                className={s.icon}
                title={dark ? "浅色模式" : "深色模式"}
                aria-label={dark ? "浅色模式" : "深色模式"}
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
            </div>
          </header>
          <div className={s.bar}>
            <div className={s.search}>
              <Search />
              <input
                ref={search}
                value={f.query}
                placeholder="搜索专辑、音乐人或标签"
                aria-label="搜索"
                onChange={(e) => filter({ ...f, query: e.target.value })}
              />
              {f.query ? (
                <button
                  aria-label="清空搜索"
                  onClick={() => filter({ ...f, query: "" })}
                >
                  <X />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div ref={panel} className={s.filter}>
              <button
                aria-expanded={options}
                aria-label="筛选"
                onClick={() => expand(!options)}
              >
                <SlidersHorizontal />
                筛选{fine.length > 0 && <b>{fine.length}</b>}
                <ChevronDown size={14} />
              </button>
              {options && (
                <div className={s.pop}>
                  {choose("genre", "流派", genres)}
                  {choose("decade", "年代", decades)}
                  {choose("tag", "个人标签", tags)}
                  <div className={s.actions}>
                    <button
                      onClick={() =>
                        filter({
                          ...filters,
                          query: f.query,
                          onlySaved: f.onlySaved,
                        })
                      }
                    >
                      重置筛选
                    </button>
                    <button className={s.primary} onClick={() => expand(false)}>
                      查看 {shown.length} 项
                    </button>
                  </div>
                </div>
              )}
            </div>
            <button
              className={s.shuffle}
              aria-label="打乱顺序"
              title="打乱顺序"
              disabled={visible.length < 2 || colorView}
              onClick={() => setSeed(randomInt())}
            >
              <Shuffle />
              <span>打乱</span>
            </button>
            <div className={s.display}>
              <label className={s.slider} title="调整封面大小">
                <Grid3X3 size={15} />
                <input
                  aria-label="封面大小"
                  type="range"
                  min="0"
                  max="4"
                  value={4 - density}
                  onChange={(e) => size(4 - Number(e.target.value))}
                />
                <Grid2X2 size={19} />
              </label>
              <button
                className={s.icon}
                aria-pressed={!hide}
                aria-label={hide ? "显示文字" : "隐藏文字"}
                title={hide ? "显示文字" : "隐藏文字"}
                onClick={() => setHide(!hide)}
              >
                {hide ? <Scan /> : <Type />}
              </button>
              <button
                className={s.icon}
                aria-label="沉浸模式"
                title="沉浸模式"
                onClick={() => {setDuel(false); immerse(true)}}
              >
                <Maximize2 />
              </button>
            </div>
          </div>
          {!colorView && records && <div className={s.scope}>
            <button aria-pressed={!offline} onClick={() => setOffline(false)}>全部目录 <span>{tiles.length}</span></button>
            <button aria-pressed={offline} onClick={() => setOffline(true)}>本地封面 <span>{tiles.filter(t => !t.record?.remote).length}</span></button>
            <span>{offline ? "仅内置与本机导入" : "远程封面按需加载"}</span>
          </div>}
          {active && (
            <div className={s.applied}>
              {shown.length} 条记录{" "}
              {fine.map((v) => (
                <span key={v}>{v}</span>
              ))}
              <button onClick={() => reset(f.onlySaved)}>
                清除条件 <X />
              </button>
            </div>
          )}
          {colorView && (
            <>
              <div className={s.colorBar}>
                <label className={s.colorPick}>
                  <input
                    aria-label="目标颜色"
                    type="color"
                    value={hsvToHex(target ?? hexToHsv("#ed4822"))}
                    onChange={(e) => setTarget(hexToHsv(e.target.value))}
                  />
                  按颜色寻找封面
                </label>
                <button className={s.primary} onClick={()=>setGolf(true)}>封面接力</button>
                {target && <button className={nearOnly ? s.primary : undefined} aria-pressed={nearOnly} onClick={()=>setNearOnly(!nearOnly)}>最接近的 12 张</button>}
                {target && (
                  <button
                    aria-label="清除颜色"
                    onClick={() => {setTarget(undefined); setNearOnly(false)}}
                  >
                    <X />
                    清除颜色
                  </button>
                )}
                <span role="status">
                  {shown.length} 张封面 ·{" "}
                  {target ? "按色彩距离排序" : "按色相渐变排序"}
                </span>
              </div>
              <div className={s.hueStrip} aria-label="色相渐变条">
                {shown.map((t) => (
                  <button
                    key={t.id}
                    title={t.title + " / " + t.artist}
                    aria-label={"渐变条打开 " + t.title}
                    onClick={() => show(t)}
                  >
                    <Cover tile={t} />
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <button
          aria-label="退出沉浸模式"
          title="退出沉浸模式 (Esc)"
          className={s.exit}
          onClick={() => immerse(false)}
        >
          <Minimize2 />
        </button>
      )}
      {(error || library?.ok === false) && (
        <p role="alert">
          {error || "浏览器未开放本地存储，暂时无法读写个人数据。"}{" "}
          <button onClick={() => location.reload()}>重试</button>
        </p>
      )}
      {duel ? (
        <Duel
          tiles={visible}
          judgments={library?.judgments ?? []}
          judge={(l, r, p) => db.judge(l, r, p).catch(() => notify(failure))}
          undo={() => db.undoJudge().catch(() => notify(failure))}
          open={show}
        />
      ) : (
        <>
          <div
        className={s.grid}
        style={
          {
            "--cols": cols,
            "--tablet": Math.max(2, cols - 1),
            "--small": [1, 2, 2, 3, 4][density],
          } as CSSProperties
        }
      >
        {shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((t) => {
          const isSaved = !!entries.get(t.id)?.saved;
          return (
            <article key={t.id}>
              <button
                className={s.cover}
                aria-label={"查看 " + t.title}
                onClick={() => show(t)}
              >
                <Cover tile={t} />
              </button>
              {!hide && !pure && (
                <div className={s.caption}>
                  <button
                    className={s.text}
                    onClick={() => show(t)}
                    title={t.title + " / " + t.artist}
                  >
                    <strong>{t.title}</strong>
                    <span className={s.meta}>
                      <span>{t.artist || "音乐人未知"}</span>
                      {t.year && <time>{t.year}</time>}
                    </span>
                  </button>
                  <button
                    className={s.like}
                    aria-label={(isSaved ? "取消收藏 " : "收藏 ") + t.title}
                    aria-pressed={isSaved}
                    onClick={() => toggle(t.id).catch(() => notify(failure))}
                  >
                    <Heart fill={isSaved ? "currentColor" : "none"} />
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {pageCount > 1 && (
        <div className={s.pages}>
          <button disabled={!page} onClick={() => turnPage(page - 1)}>
            上一页
          </button>
          <span>
            {page + 1} / {pageCount}
          </span>
          <button
            disabled={page + 1 === pageCount}
            onClick={() => turnPage(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
      {!shown.length && (
        <div className={s.empty}>
          {!records ? (
            "正在整理封面…"
          ) : (
            <>
              <h2>
                {active
                  ? "没有符合条件的封面"
                  : f.onlySaved
                    ? "收藏夹还是空的"
                    : "暂无封面"}
              </h2>
              <p>
                {active
                  ? "换个关键词，或移除一些筛选条件。"
                  : "在画廊轻点爱心，把喜欢的封面留在这里。"}
              </p>
              <button
                className={s.primary}
                onClick={() => {
                  reset();
                  immerse(false);
                }}
              >
                返回全部封面
              </button>
            </>
          )}
        </div>
      )}
        </>
      )}
      {!pure && (
        <footer>
          <span>
            唱片封面的分岔花园
            {import.meta.env.PROD && (
              <>
                　/　
                <a
                  href={import.meta.env.BASE_URL + "NOTICES.txt"}
                  target="_blank"
                  rel="noreferrer"
                >
                  署名与许可
                </a>
              </>
            )}
          </span>
          <button onClick={() => window.scrollTo(0, 0)}>
            回到顶部 <ArrowUp />
          </button>
        </footer>
      )}
      {notice && (
        <div role="status" className={s.toast}>
          {notice}
        </div>
      )}
      {golf && <CoverGolf tiles={shown} features={featureMap} open={show} close={()=>setGolf(false)} />}
      {rooms && <Rooms tiles={tiles} entries={entries} open={show} close={()=>setRooms(false)} />}
      {detail && (
        <Detail
          key={detail.id}
          tile={detail}
          entry={entries.get(detail.id) ?? blank(detail.id)}
          feature={
            detail.record?.usage
              ? featureMap.get(detail.record.usage.artwork.id)
              : undefined
          }
          related={tiles.filter(
            (t) =>
              t.id !== detail.id &&
              t.record &&
              t.record.group.id === detail.record?.group.id,
          )}
          open={show}
          close={() => inspect(undefined)}
          move={move}
          canMove={shown.some((t) => t.id !== detail.id)}
          random={random}
          toggle={() => toggle(detail.id)}
        />
      )}
      {data && (
        <DataPanel
          close={() => manage(false)}
          done={(id) => {
            manage(false);
            reset();
            notify(id ? "已添加到本地画廊" : "备份已合并");
            window.scrollTo(0, 0);
          }}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
