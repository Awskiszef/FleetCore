import { maskEmail, maskPhone, projectCustomerForRole } from './pii';

describe('PII helpers', () => {
  it('maskuje e-mail i telefon', () => {
    expect(maskEmail('jan.kowalski@warsztat.pl')).toBe('j***@warsztat.pl');
    expect(maskPhone('+48 600 700 800')).toBe('***800');
  });

  it('ukrywa PII klienta przed mechanikiem', () => {
    const projected = projectCustomerForRole(
      {
        id: 'c1',
        fullName: 'Jan Kowalski',
        phone: '600700800',
        email: 'jan@example.com',
        nip: '1234567890',
        notes: 'VIP',
        address: 'Testowa 1',
      },
      'MECHANIC',
    );

    expect(projected).toEqual({
      id: 'c1',
      fullName: 'Jan Kowalski',
      firstName: null,
      lastName: null,
      companyName: null,
    });
    expect(projected).not.toHaveProperty('phone');
    expect(projected).not.toHaveProperty('email');
    expect(projected).not.toHaveProperty('nip');
  });
});
