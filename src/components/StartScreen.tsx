interface StartScreenProps {
  onStart: () => void;
}

/** Ekran powitalny: jeden duży przycisk „Zacznij grę”. */
export default function StartScreen({ onStart }: StartScreenProps) {
  return (
    <div className="start">
      <div className="start__card">
        <h1 className="start__title">Brydż dla seniora</h1>
        <p className="start__lead">
          Grasz na Południu (na dole stołu). Północ to Twój partner, Wschód i Zachód to przeciwnicy.
        </p>
        <ul className="start__list">
          <li>Licytujesz, klikając odzywkę w panelu po prawej.</li>
          <li>Karty zagrywasz, klikając je w swojej ręce.</li>
          <li>Gdy kontrakt należy do Was, prowadzisz obie ręce swojej pary (na dole i u góry stołu).</li>
          <li>Przycisk „Podpowiedź” podpowie odzywkę albo kartę.</li>
        </ul>
        <button className="btn btn--primary btn--huge" onClick={onStart} autoFocus>
          Zacznij grę
        </button>
      </div>
    </div>
  );
}
