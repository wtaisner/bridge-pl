import { AuctionResult, Strain } from './types';

/** Punkty za lewy kontraktowe według poziomu i miana. */
export function contractTrickValue(level: number, strain: Strain): number {
  if (strain === 'NT') return 40 + 30 * (level - 1);
  if (strain === 'H' || strain === 'S') return 30 * level;
  return 20 * level; // trefl i karo
}

export interface ScoreOptions {
  /** Czy para NS ma już partię (z poprzednich rozdań). */
  vulnerableNS: boolean;
  /** Czy para EW ma już partię. */
  vulnerableEW: boolean;
}

export interface ScoreResult {
  /** Punkty dla pary NS (może być ujemne). */
  ns: number;
  /** Punkty dla pary EW. */
  ew: number;
  /** Liczba lew wziętych przez rozgrywającego. */
  tricksTaken: number;
  /** Czy kontrakt został zrealizowany. */
  made: boolean;
  /** Czy para rozgrywająca zdobyła partię w tym rozdaniu. */
  gameMade: boolean;
  /** Opis po polsku. */
  description: string;
}

/**
 * Klasyczna punktacja brydża kontraktowego (rubber/partia).
 * Zwraca punkty dla obu par (NS i EW).
 */
export function scoreDeal(auction: AuctionResult, tricksTaken: number, opts: ScoreOptions): ScoreResult {
  const { level, strain, doubled, declarer } = auction;
  const declarerNS = declarer === 'N' || declarer === 'S';
  const vulnerable = declarerNS ? opts.vulnerableNS : opts.vulnerableEW;
  const needed = level + 6;
  const made = tricksTaken >= needed;
  const diff = tricksTaken - needed; // + = nadwyżki, - = niedobór

  let declarerScore = 0;
  let defenderScore = 0;
  let gameMade = false;
  const parts: string[] = [];

  const baseTrickValue = contractTrickValue(level, strain);
  const mult = doubled === 1 ? 2 : doubled === 2 ? 4 : 1;

  if (made) {
    const contractPoints = baseTrickValue * mult;
    declarerScore += contractPoints;
    parts.push(`Kontrakt zrealizowany (+${contractPoints} pkt za lewy kontraktowe)`);
    if (contractPoints >= 100) {
      gameMade = true;
      declarerScore += vulnerable ? 500 : 300;
      parts.push(`Partia! Premia ${vulnerable ? 500 : 300} pkt`);
    } else {
      declarerScore += 50;
      parts.push('Premia za częściówkę +50 pkt');
    }

    // Nadwyżki
    if (diff > 0) {
      let overPerTrick: number;
      if (doubled === 1) {
        overPerTrick = vulnerable ? 200 : 100;
      } else if (doubled === 2) {
        overPerTrick = vulnerable ? 400 : 200;
      } else {
        overPerTrick = strain === 'NT' || strain === 'H' || strain === 'S' ? 30 : 20;
      }
      const over = overPerTrick * diff;
      declarerScore += over;
      parts.push(`Nadwyżki: ${diff} × ${overPerTrick} = +${over} pkt`);
    }

    // Premie za kontrę / rekontrę (insult)
    if (doubled === 1) {
      declarerScore += 50;
      parts.push('Premia za zrealizowanie kontry +50 pkt');
    } else if (doubled === 2) {
      declarerScore += 100;
      parts.push('Premia za zrealizowanie rekontry +100 pkt');
    }

    // Szlem
    if (level === 6) {
      const slam = vulnerable ? 750 : 500;
      declarerScore += slam;
      parts.push(`Szlem mały +${slam} pkt`);
    } else if (level === 7) {
      const gslam = vulnerable ? 1500 : 1000;
      declarerScore += gslam;
      parts.push(`Szlem wielki +${gslam} pkt`);
    }
  } else {
    const under = -diff; // ile lew brakuje
    if (doubled === 0) {
      const penalty = vulnerable ? 100 * under : 50 * under;
      defenderScore += penalty;
      parts.push(`Wpadka bez kontry: ${under} × ${vulnerable ? 100 : 50} = ${penalty} pkt dla obrońców`);
    } else {
      // Kontra / rekontra - rosnące kary
      let penalty = 0;
      for (let i = 1; i <= under; i++) {
        if (vulnerable) {
          penalty += i === 1 ? 200 : 300;
        } else {
          if (i === 1) penalty += 100;
          else if (i <= 3) penalty += 200;
          else penalty += 300;
        }
      }
      if (doubled === 2) penalty *= 2;
      defenderScore += penalty;
      parts.push(
        `Wpadka ${doubled === 1 ? 'z kontrą' : 'z rekontrą'}: ${under} lew = ${penalty} pkt dla obrońców`
      );
    }
  }

  const ns = declarerNS ? declarerScore - defenderScore : defenderScore - declarerScore;
  const ew = -ns;

  return {
    ns,
    ew,
    tricksTaken,
    made,
    gameMade,
    description: parts.join('. ') + '.',
  };
}

/** Łączna punktacja dla obu par z listy rozdań. */
export function totalScore(results: ScoreResult[]): { ns: number; ew: number } {
  let ns = 0;
  let ew = 0;
  for (const r of results) {
    ns += r.ns;
    ew += r.ew;
  }
  return { ns, ew };
}

/** Czy kontrakt daje partię (100+ pkt za lewy kontraktowe). */
export function isGameContract(level: number, strain: Strain, doubled: 0 | 1 | 2): boolean {
  const mult = doubled === 1 ? 2 : doubled === 2 ? 4 : 1;
  return contractTrickValue(level, strain) * mult >= 100;
}
