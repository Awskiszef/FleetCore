import { soleTrader } from './sole-trader';

describe('Rozpoznawanie właściciela JDG', () => {
  it.each([
    ['JAN KOWALSKI USŁUGI', 'Jan', 'Kowalski'],
    ['Warsztat Anna Maria Żak-Nowak', 'Anna Maria', 'Żak-Nowak'],
    ['KOWALSKI JAN', 'Jan', 'Kowalski'],
    ['Transport ŁUKASZ GÓRSKI', 'Łukasz', 'Górski'],
  ])('wyodrębnia imię i nazwisko z nazwy %s', (name, firstName, lastName) => {
    expect(soleTrader(name)).toEqual({ isJdg: true, firstName, lastName });
  });

  it.each([
    'Jan Kowalski Sp z o.o.',
    'Jan Kowalski i Anna Nowak s.c.',
    'Jan Kowalski Spółka Jawna',
    'FUNDACJA JAN KOWALSKI',
    'Auto Serwis',
    'Serwis Jan',
    'Jan Kowalski Anna Nowak',
  ])('pomija spółki, marki i niejednoznaczne nazwy %s', (name) => {
    expect(soleTrader(name)).toEqual({});
  });
});
