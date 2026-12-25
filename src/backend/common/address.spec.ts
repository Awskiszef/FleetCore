import {
  addressForWrite,
  formatAddress,
  readAddress,
  splitAddress,
} from './address';

describe('Adres klienta i dostawcy', () => {
  const fields = {
    street: 'ul. 3 Maja',
    buildingNumber: '12A',
    apartmentNumber: '4',
    postalCode: '00-001',
    city: 'Nowy Dwór Mazowiecki',
  };

  it.each([
    'ul. 3 Maja 12A/4, 00-001 Nowy Dwór Mazowiecki',
    'ul/ 3 Maja 12A lok. 4 00-001 Nowy Dwór Mazowiecki',
    '00-001 Nowy Dwór Mazowiecki, ul. 3 Maja 12A/4',
  ])('rozdziela adres %s', (value) => {
    expect(splitAddress(value)).toEqual(fields);
  });

  it('obsługuje miejscowości bez ulicy i nie dopisuje brakujących danych', () => {
    expect(splitAddress('17, 12-345 Nowa Wieś')).toMatchObject({
      street: null,
      buildingNumber: '17',
      city: 'Nowa Wieś',
    });
    expect(formatAddress(splitAddress(''))).toBe('');
    expect(formatAddress(splitAddress('Nietypowy adres'))).toBe(
      'Nietypowy adres',
    );
  });

  it('przechowuje adres złożony i pozwala usunąć sam numer lokalu', () => {
    const address = formatAddress(fields);
    expect(addressForWrite(fields)).toEqual({ ...fields, address });
    expect(readAddress({ address })).toEqual(fields);
    expect(addressForWrite({ apartmentNumber: '' }, { address })).toEqual({
      ...fields,
      apartmentNumber: null,
      address: 'ul. 3 Maja 12A, 00-001 Nowy Dwór Mazowiecki',
    });
    expect(addressForWrite({}, fields)).toEqual({});
    const legacy = 'ul. 3 Maja 12A lok. 4, 00-001 Nowy Dwór Mazowiecki';
    expect(addressForWrite(fields, { address: legacy })).toEqual({
      ...fields,
      address: legacy,
    });
    expect(addressForWrite({ address: '' }, fields)).toMatchObject({
      address: null,
      street: null,
      city: null,
    });
  });
});
