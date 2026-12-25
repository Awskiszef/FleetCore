import {
  responseContainsSensitiveField,
  stripSensitiveFields,
} from './sanitize-response';

describe('stripSensitiveFields', () => {
  it('usuwa passwordHash z zagnieżdżonych obiektów użytkownika', () => {
    const payload = {
      id: 'order-1',
      assignedMechanic: {
        id: 'user-1',
        email: 'mechanik@example.com',
        passwordHash: 'secret-hash',
        tokenVersion: 3,
      },
      history: [
        {
          id: 'h-1',
          user: {
            id: 'user-2',
            fullName: 'Jan Kowalski',
            passwordHash: 'another-hash',
          },
        },
      ],
    };

    const sanitized = stripSensitiveFields(payload);

    expect(responseContainsSensitiveField(payload)).toBe(true);
    expect(responseContainsSensitiveField(sanitized)).toBe(false);
    expect(sanitized.assignedMechanic).not.toHaveProperty('passwordHash');
    expect(sanitized.assignedMechanic).not.toHaveProperty('tokenVersion');
    expect(sanitized.history[0].user).not.toHaveProperty('passwordHash');
    expect(sanitized.assignedMechanic.email).toBe('mechanik@example.com');
  });
});
