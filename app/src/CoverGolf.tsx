import { useState } from "react";
import { Cover, Dialog, failure } from "./Panels";
import { db } from "./library";
import { buildCourse, deal, routes } from "./course";
import type { Tile } from "./gallery";
import type { VisualFeature } from "./model";
import s from "./golf.module.css";

type Props = {
  tiles: Tile[];
  features: Map<string,VisualFeature>;
  close: () => void;
  open: (tile: Tile) => void;
};

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function CoverGolf({tiles, features, close, open}: Props) {
  // Freeze the filtered pool for this visit, even if an IndexedDB write
  // re-renders the gallery while the player is deciding on the next move.
  const [course] = useState(()=>buildCourse(tiles,features));
  const {graph,tiles:cards} = course;
  const [solution, setSolution] = useState(()=>deal(graph,seed()));
  const [walk, setWalk] = useState<string[]>(()=>solution.slice(0,1));
  const [hint, setHint] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  if (!solution.length) return <Dialog title="封面接力" close={close}>
    <div className={s.game}><h2>封面接力</h2>
      <p>至少需要两张不同、允许分析且有色彩特征的封面。试着清除筛选再来。</p>
    </div>
  </Dialog>;

  const here=walk[walk.length-1], goal=solution[solution.length-1];
  const won=here===goal, par=solution.length-1;
  const seen = new Set(walk);
  const route = routes(graph,here,seen).get(goal);
  function go(next:string[]) {
    setHint(false);
    setWalk(next);
    setError("");
    setSaved(false);
  }
  function nextRound() {
    let next=deal(graph,seed());
    if (next[0]===solution[0] && next.at(-1)===goal) {
      const other=[...graph.keys()].find(id=>id!==solution[0])!;
      const alternatives=[...routes(graph,other).values()].filter(p=>p.length>=2 && p.length<=7);
      next=alternatives.at(-1) ?? next;
    }
    setSolution(next);
    go(next.slice(0,1));
  }
  async function collect() {
    if (saving || saved || !won) return;
    setSaving(true);
    setError("");
    try {
      await db.saveRoom({
        id:crypto.randomUUID(), background:"paper", columns:3,
        title:("封面接力 · "+cards.get(here)!.title).slice(0,100),
        introduction:"从「"+cards.get(walk[0])!.title+"」到「"+cards.get(here)!.title+
          "」，走了 "+(walk.length-1)+" 步，最短 "+par+" 步。",
        items:walk.map((id,i)=>({id,note:i===0?"起点":i===walk.length-1?"终点":"第 "+i+" 步"})),
        updatedAt:new Date().toISOString(),
      });
      setSaved(true);
    } catch { setError(failure); }
    finally { setSaving(false); }
  }
  function endpoint(id:string,label:string) {
    const t=cards.get(id)!;
    return <button className={s.endpoint} aria-label={"查看"+label+"档案 "+t.title} onClick={()=>open(t)}>
      <Cover key={id} tile={t} large />
      <span><small>{label}</small><strong>{t.title}</strong><small>{t.artist}</small></span>
    </button>;
  }
  return <Dialog title="封面接力" close={close} wide>
    <section className={s.game}>
      <small className={s.kicker}>SLEEVE GARDEN　 /　COVER GOLF</small>
      <h2>封面接力</h2>
      <p>每步选一张颜色相近的封面，走到右边那一张。走过的封面不能再选，可以退回重走。</p>
      <div className={s.ends}>
        {endpoint(here,"当前")}
        <div className={s.score} aria-live="polite">
          <strong>{walk.length-1} 步</strong>
          <small>最短 {par} 步</small>
        </div>
        {endpoint(goal,"终点")}
      </div>
      {won ? <div className={s.finish}>
        <h3 role="status">{walk.length-1===par?"抵达 · 最短路线":"抵达 · 多走了 "+(walk.length-1-par)+" 步"}</h3>
        <button disabled={saving || saved} onClick={collect}>
          {saved?"已存入私人展厅":saving?"保存中…":"把这条路存为展厅"}
        </button>
        {error && <p role="alert">{error}</p>}
      </div> : <>
        <div className={s.actions}>
          <strong>下一张</strong>
          <button aria-pressed={hint} onClick={()=>setHint(!hint)} disabled={!route}>
            {hint?"收起提示":"提示一步"}
          </button>
        </div>
        {!route && <p role="status">这条支路已经走不到终点了。退一步，试试别的封面。</p>}
        <div className={s.choices}>
          {graph.get(here)!.map((id,i)=>{
            const tile=cards.get(id)!;
            const guide=hint && route?.[1]===id;
            return <button key={id} aria-label={"走向 "+tile.title+(guide?" · 推荐这张":"")}
              className={guide?s.guide:undefined} disabled={seen.has(id)} onClick={()=>go([...walk,id])}>
              <Cover tile={tile} />
              <span>{seen.has(id)?"已走过":guide?"推荐这张":"0"+(i+1)}</span>
              <strong>{tile.title}</strong>
            </button>;
          })}
        </div>
      </>}
      <div className={s.trail} aria-label="已走路线">
        {walk.map((id,i)=><button key={id} onClick={()=>open(cards.get(id)!)}
          aria-label={"查看第 "+i+" 步的档案 "+cards.get(id)!.title}>
          <Cover tile={cards.get(id)!} />
        </button>)}
      </div>
      <div className={s.actions}>
        <button disabled={walk.length===1 || saving} onClick={()=>go(walk.slice(0,-1))}>退一步</button>
        <button disabled={walk.length===1 || saving} onClick={()=>go(walk.slice(0,1))}>重新走</button>
        <button disabled={saving} onClick={nextRound}>换一道题</button>
      </div>
      <p className={s.foot}>本局 {cards.size} 张{course.total>cards.size?"（已截取）":""} · 仅使用筛选内可分析的本地封面。
        按色调和颜色分布挑选最多四个近邻，去路与回路可能不同。点上方封面或下方路线可看档案。</p>
    </section>
  </Dialog>;
}
