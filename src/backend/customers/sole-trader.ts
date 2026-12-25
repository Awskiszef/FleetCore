// MF and VIES usually return only the registered business name. A known
// given name anchors the fallback, so a two-word brand alone is insufficient.
const givenNames = new Set(
  `adam adrian agata agnieszka albert aldona alan aleksander aleksandra alicja alina amanda amadeusz amelia anastazja andrzej angelika anna antoni antonina arkadiusz artur bartłomiej bartlomiej bartosz benedykt bernadeta barbara beata bernard bogdan bogusław bożena bronisław
   cezary cyprian czesław damian daniel danuta dariusz daria dawid dominik dominika dorota edmund edward edyta elżbieta elzbieta eliza emanuel emil emilia ewa ewelina filip franciszek gabriel gabriela grażyna grzegorz halina hanna helena henryk hubert
   ignacy ilona irmina iga igor irek irena ireneusz iwona iza izabela jacek jadwiga jakub jan janina janusz jarosław jerzy joanna jolanta józef jozef julian julia justyna kacper kajetan kamil kamila karol karolina katarzyna kazimierz kinga klara klaudia konrad krystian krystyna krzysztof ksawery
   lech leszek lidia liliana lucyna łucja ludwik łukasz lukasz maciej magda magdalena maja małgorzata marcel marcin marek maria marianna marian mariusz marta martyna marzena mateusz matylda michał michal mieczysław mikołaj mirosław monika
   natalia natasza nikola nina norbert olga oliwia oliver oskar patrycja patryk paulina paweł pawel piotr przemysław radosław rafał renata robert roman ryszard sebastian sławomir stanisław stanisława stefan stefania sylwia szczepan szymon
   tadeusz teresa tomasz urszula waldemar weronika wiesław wiesława wiktor wiktoria witold włodzimierz wojciech zbigniew zdzisław zofia zuzanna`.split(
    /\s+/,
  ),
);

const organization =
  /(?:^|[^\p{L}])(?:sp[oó]łk\p{L}*|spolka|sp\.?|s\.?\s*[ack]\.?|p\.?s\.?a\.?|fundacja|stowarzyszenie|sp[oó]łdzielnia|gmina|szkoła|urząd|parafia|wspólnota|instytut|bank|klub|ltd|gmbh)(?=$|[^\p{L}])/iu;
const tradeWord =
  /^(?:auto|serwis|service|naprawa|warsztat|mechanika|firma|transport|usługi|uslugi|handel|sklep|zakład|zaklad|gabinet|biuro|studio|kancelaria|hurtownia|fhu|phu|pphu|puh|polska|produkcja|motoryzacja|budownictwo|i|oraz|syn|synowie)$/iu;

function displayName(value: string) {
  const name = value.trim().replace(/\s+/g, ' ');
  if (name !== name.toUpperCase() && name !== name.toLowerCase()) return name;
  return name
    .toLowerCase()
    .replace(/(^|[- ’'])\p{L}/gu, (s) => s.toUpperCase());
}

export function soleTrader(
  name: string,
  first?: string,
  last?: string,
  confirmed = false,
) {
  if (!confirmed && organization.test(name)) return {};
  if (first?.trim() && last?.trim() && !/X{4,}/i.test(first + last)) {
    return {
      isJdg: true,
      firstName: displayName(first),
      lastName: displayName(last),
    };
  }

  const words = name
    .split(/\s+/)
    .map((w) => w.replace(/^[„"“(]+|[”"),;:]+$/gu, ''));
  const isGiven = (word: string) => givenNames.has(word?.toLowerCase());
  const isSurname = (word: string) =>
    !!word &&
    /^\p{L}{2,}(?:[-’']\p{L}+)*$/u.test(word) &&
    !tradeWord.test(word) &&
    !isGiven(word) &&
    !/X{4,}/i.test(word);
  const candidates = [];
  for (let i = 0; i < words.length; i++) {
    if (!isGiven(words[i])) continue;
    const next = words[i + 1];
    const previous = words[i - 1];
    if (isSurname(next)) {
      const firstName = isGiven(previous)
        ? [previous, words[i]].join(' ')
        : words[i];
      candidates.push({
        firstName: displayName(firstName),
        lastName: displayName(next),
      });
    } else if (isSurname(previous) && !isGiven(next)) {
      candidates.push({
        firstName: displayName(words[i]),
        lastName: displayName(previous),
      });
    }
  }
  if (candidates.length === 1) return { isJdg: true, ...candidates[0] };
  return confirmed ? { isJdg: true } : {};
}
