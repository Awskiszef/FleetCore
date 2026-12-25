import { ROLES_KEY } from '../auth/roles.decorator';
import { FleetController } from './fleet.controller';

describe('FleetController RBAC', () => {
  it('ogranicza zapis floty do OWNER i ADMIN', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, FleetController.prototype.createVehicle),
    ).toEqual(['OWNER', 'ADMIN']);
    expect(
      Reflect.getMetadata(ROLES_KEY, FleetController.prototype.updateVehicle),
    ).toEqual(['OWNER', 'ADMIN']);
    expect(
      Reflect.getMetadata(ROLES_KEY, FleetController.prototype.remove),
    ).toEqual(['OWNER', 'ADMIN']);
    expect(
      Reflect.getMetadata(ROLES_KEY, FleetController.prototype.createLog),
    ).toEqual(['OWNER', 'ADMIN']);
    expect(
      Reflect.getMetadata(ROLES_KEY, FleetController.prototype.removeLog),
    ).toEqual(['OWNER', 'ADMIN']);
  });
});
