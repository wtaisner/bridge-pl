interface TopBarProps {
  contractLine: string;
  subLine: string;
  metaLine: string;
  message: string;
  hint: string;
  myLine: string;
  theirLine: string;
  canUndo: boolean;
  hintDisabled: boolean;
  hasLastTrick: boolean;
  onHint: () => void;
  onUndo: () => void;
  onNewDeal: () => void;
  onLastTrick: () => void;
}

export default function TopBar(p: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar__row">
        <div className="topbar__info">
          <div className="topbar__contract">{p.contractLine}</div>
          <div className="topbar__sub">{p.subLine}</div>
          <div className="topbar__meta">{p.metaLine}</div>
          <div className="topbar__msg">{p.message}</div>
        </div>

        <div className="topbar__mid">
          <div className="counter counter--mine">{p.myLine}</div>
          <div className="counter counter--theirs">{p.theirLine}</div>
          <button className="btn btn--small" onClick={p.onLastTrick} disabled={!p.hasLastTrick}>
            Ostatnia lewa
          </button>
        </div>

        <div className="topbar__buttons">
          <button className="btn" onClick={p.onHint} disabled={p.hintDisabled}>
            Podpowiedź
          </button>
          <button className="btn" onClick={p.onUndo} disabled={!p.canUndo}>
            Cofnij
          </button>
          <button className="btn btn--primary" onClick={p.onNewDeal}>
            Nowe rozdanie
          </button>
        </div>
      </div>

      {p.hint && <div className="hintbar">{p.hint}</div>}
    </header>
  );
}
