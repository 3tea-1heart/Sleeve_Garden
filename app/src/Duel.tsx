import { useEffect, useMemo, useState } from "react";
import { SkipForward, Swords, Trophy, Undo2 } from "lucide-react";
import type { Tile } from "./gallery";
import { Cover } from "./Panels";
import { rankings, type Judgment } from "./elo";
import s from "./style.module.css";

const randomInt = () => crypto.getRandomValues(new Uint32Array(1))[0];

function randomPair(tiles: Tile[]): [Tile, Tile] | undefined {
  if (tiles.length < 2) return undefined;
  const a = randomInt() % tiles.length;
  let b = randomInt() % tiles.length;
  while (b === a) b = randomInt() % tiles.length;
  return [tiles[a], tiles[b]];
}

export function Duel({
  tiles,
  judgments,
  judge,
  undo,
  open,
}: {
  tiles: Tile[];
  judgments: Judgment[];
  judge: (left: string, right: string, pick: "left" | "right" | "skip") => void;
  undo: () => void;
  open: (t: Tile) => void;
}) {
  const [pair, setPair] = useState<[Tile, Tile]>();
  useEffect(() => setPair(randomPair(tiles)), [tiles]);
  const top = useMemo(() => rankings(judgments), [judgments]);
  const byId = useMemo(() => new Map(tiles.map((t) => [t.id, t])), [tiles]);
  const pick = (side: "left" | "right") => {
    if (!pair) return;
    judge(pair[0].id, pair[1].id, side);
    setPair(randomPair(tiles));
  };
  const skip = () => {
    if (!pair) return;
    judge(pair[0].id, pair[1].id, "skip");
    setPair(randomPair(tiles));
  };
  const card = (t: Tile, side: "left" | "right") => (
    <button
      className={s.duelCard}
      aria-label={"选这张 " + t.title}
      onClick={() => pick(side)}
    >
      <Cover large tile={t} />
      <span className={s.duelMeta}>
        <strong>{t.title}</strong>
        <i>{t.artist || "音乐人未知"}</i>
      </span>
    </button>
  );
  return (
    <section className={s.duel} aria-label="封面对决">
      <header className={s.duelHead}>
        <div>
          <h2>
            <Swords /> 封面对决
          </h2>
          <p>
            凭直觉选一张更打动你的封面。选择会更新本地 Elo 排行榜，
            {judgments.length} 次判断已记录，可撤销。
          </p>
        </div>
        <div className={s.duelTools}>
          <button disabled={!judgments.length} onClick={undo}>
            <Undo2 />
            撤销
          </button>
          <button disabled={!pair} onClick={skip}>
            <SkipForward />
            跳过
          </button>
        </div>
      </header>
      {pair ? (
        <div className={s.duelStage}>
          {card(pair[0], "left")}
          <span className={s.vs}>VS</span>
          {card(pair[1], "right")}
        </div>
      ) : (
        <p className={s.duelEmpty}>至少需要两张封面才能开始对决。</p>
      )}
      {top.length > 0 && (
        <div className={s.board}>
          <h3>
            <Trophy /> 个人封面排行榜
          </h3>
          <ol>
            {top.filter(([id]) => byId.has(id)).slice(0, 30).map(([id, rating], i) => {
              const t = byId.get(id);
              if (!t) return null;
              return (
                <li key={id}>
                  <button onClick={() => open(t)}>
                    <span className={s.rank}>{i + 1}</span>
                    <Cover tile={t} />
                    <span className={s.boardMeta}>
                      <strong>{t.title}</strong>
                      <i>{t.artist || "音乐人未知"}</i>
                    </span>
                    <b>{rating}</b>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
