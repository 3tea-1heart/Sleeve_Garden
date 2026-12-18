import { useState, useMemo, type CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, ArrowRight, Grip, Plus, X } from "lucide-react";
import { db, reorder, type CollectionEntry, type Exhibition } from "./library";
import { Cover, Dialog, failure } from "./Panels";
import { select, filters, type Tile } from "./gallery";
import s from "./rooms.module.css";

const tones = { paper: "象牙白", ink: "墨黑", clay: "砖红", sage: "灰绿" };
const fresh = (): Exhibition => ({
  id: crypto.randomUUID(), title: "", introduction: "", background: "paper",
  columns: 3, items: [], updatedAt: new Date().toISOString(),
});
type Props = {
  tiles: Tile[];
  entries: Map<string, CollectionEntry>;
  open: (tile: Tile) => void;
  close: () => void;
};

export function Rooms({tiles, entries, open, close}: Props) {
  const rooms = useLiveQuery(() => db.exhibitions.orderBy("updatedAt").reverse().toArray(), []);
  const [selected, choose] = useState("");
  const [draft, edit] = useState<Exhibition>();
  const [query, search] = useState("");
  const [saved, favorites] = useState(false);
  const [count, more] = useState(24);
  const [error, warn] = useState("");
  const [over, hover] = useState<number>();
  const room = draft ?? rooms?.find(r=>r.id===selected) ?? rooms?.[0];
  const index = useMemo(()=>new Map(tiles.map(t=>[t.id,t])),[tiles]);
  const pool = useMemo(()=> select(tiles,entries,{...filters,query,onlySaved:saved}),[tiles,entries,query,saved]);
  const used = new Set(room?.items.map(i=>i.id));
  function change(fields: Partial<Exhibition>) {
    if(draft) edit({...draft,...fields});
  }
  function move(from:number,to:number){
    if(draft) change({items:reorder(draft.items,from,to)});
  }
  function finish(){
    edit(undefined); search(""); more(24); favorites(false); warn("");
  }
  async function save(){
    if(!draft) return;
    try {
      const row = await db.saveRoom(draft);
      choose(row.id); finish();
    } catch { warn(failure); }
  }
  async function remove(){
    if(!room || !confirm("删除「"+room.title+"」？收藏和原图都会保留。")) return;
    try { await db.exhibitions.delete(room.id); choose(""); finish(); } catch { warn(failure); }
  }
  return <Dialog title="私人展厅" wide close={()=>{
    if (!draft || confirm("放弃尚未保存的展厅修改？")) close();
  }}>
    <div className={s.rooms}>
      <div className={s.head}>
        <b>私人展厅</b>
        {!draft && rooms?.length ? <select aria-label="切换展厅" value={room?.id} onChange={e=>choose(e.target.value)}>
          {rooms.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}
        </select> : null}
        {!draft && room && <button onClick={()=>edit(room)}>编辑展厅</button>}
        {!draft ? <button className={s.action} onClick={()=>edit(fresh())}><Plus/>新建展厅</button> :
          <><button onClick={finish}>取消</button><button disabled={!draft.title.trim()} className={s.action} onClick={save}>保存展厅</button></>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!room && <div className={s.empty}>
        <h2>从一张封面开始策展</h2>
        <p>给展厅起个名字，把喜欢的封面排在一起，写下它们之间的联系。</p>
        <div>{tiles.slice(0,4).map(t=><Cover key={t.id} tile={t}/>)}</div>
      </div>}
      {draft && <div className={s.settings}>
        <input aria-label="展厅标题" placeholder="展厅标题" autoFocus maxLength={100} value={draft.title} onChange={e=>change({title:e.target.value})}/>
        <textarea aria-label="展厅介绍" rows={2} placeholder="写一段展览前言…" maxLength={2000} value={draft.introduction} onChange={e=>change({introduction:e.target.value})}/>
        <div className={s.line}>
          <label>背景<select aria-label="展厅背景" value={draft.background} onChange={e=>change({background:e.target.value as Exhibition["background"]})}>
            {Object.entries(tones).map(([v,k])=><option key={v} value={v}>{k}</option>)}
          </select></label>
          <label>排列<select aria-label="展厅列数" value={draft.columns} onChange={e=>change({columns:Number(e.target.value) as Exhibition["columns"]})}>
            {[2,3,4].map(n=><option key={n} value={n}>{n} 列</option>)}
          </select></label>
          <small>拖动把手或点箭头调整顺序</small>
        </div>
      </div>}
      {room && <section className={s.wall} data-tone={room.background} style={{"--cols":room.columns} as CSSProperties}>
        {!draft && <><small>SLEEVE GARDEN　 /　{room.items.length} 件展品</small>
          <h2>{room.title}</h2>{room.introduction && <p>{room.introduction}</p>}</>}
        {!room.items.length && <p>{draft?"在下方点选封面加入展厅":"点击编辑展厅，添加第一件展品。"}</p>}
        <div className={s.grid} data-edit={!!draft}>
          {room.items.map(({id,note},i)=>{
            const tile=index.get(id);
            return <figure key={id} data-slot={i} className={over===i?s.over:undefined}>
              {tile ? <button className={s.art} aria-label={"展品 "+tile.title} onClick={()=>open(tile)}><Cover tile={tile}/></button> : <p>目录中暂缺该封面</p>}
              {draft ? <>
                <div className={s.move}>
                  <span className={s.grip} aria-label={"拖动展品 "+(i+1)}
                    onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);hover(i)}}
                    onPointerMove={e=>{
                      if(!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                      const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-slot]");
                      hover(slot?Number(slot.dataset.slot):undefined);
                    }}
                    onPointerUp={e=>{
                      const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-slot]");
                      if(slot)move(i,Number(slot.dataset.slot));
                      hover(undefined);
                    }}
                    onPointerCancel={()=>hover(undefined)}><Grip/></span>
                  <button aria-label={"前移 "+(i+1)} disabled={!i} onClick={()=>move(i,i-1)}><ArrowLeft/></button>
                  <button aria-label={"后移 "+(i+1)} disabled={i===room.items.length-1} onClick={()=>move(i,i+1)}><ArrowRight/></button>
                  <button aria-label={"移出 "+(i+1)} onClick={()=>change({items:room.items.filter(x=>x.id!==id)})}><X/></button>
                </div>
                <textarea rows={2} maxLength={600} placeholder="展品注释" aria-label={"展品注释 "+(i+1)} value={note}
                  onChange={e=>change({items:room.items.map(item=>item.id===id?{id,note:e.target.value}:item)})}/>
              </> : <figcaption><strong>{tile?.title}</strong><small>{tile?.artist}</small>{note && <p>{note}</p>}</figcaption>}
            </figure>;
          })}
        </div>
      </section>}
      {draft && <>
        <div className={s.picker}>
          <input type="search" aria-label="搜索展品" placeholder="搜索专辑、音乐人或标签" value={query} onChange={e=>{search(e.target.value);more(24)}}/>
          <button aria-pressed={saved} onClick={()=>{favorites(!saved);more(24)}}>只看收藏</button>
          <span>已选 {draft.items.length}</span>
        </div>
        {!pool.length && <p>没有匹配的封面</p>}
        <div className={s.pool}>{pool.slice(0,count).map(t=><button key={t.id} className={s.art} title={t.title+" / "+t.artist}
          aria-label={"添加 "+t.title} disabled={used.has(t.id)} onClick={()=>change({items:[...draft.items,{id:t.id,note:""}]})}>
          <Cover tile={t}/>{used.has(t.id)&&<b>已选</b>}</button>)}</div>
        {pool.length>count && <button className={s.action} onClick={()=>more(count+24)}>更多封面</button>}
        {rooms?.some(r=>r.id===draft.id) && <button className={s.remove} onClick={remove}>删除展厅</button>}
      </>}
    </div>
  </Dialog>
}
