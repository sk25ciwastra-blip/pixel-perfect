import assert from 'node:assert/strict';
import {canViewKinerjaPreview} from '../src/lib/kinerja-preview-access';
for(const role of ['receptionist','housekeeping','supervisor'])assert.equal(canViewKinerjaPreview('karyawan',role),true);
for(const role of ['inspector','investor',null])assert.equal(canViewKinerjaPreview('karyawan',role),false);
assert.equal(canViewKinerjaPreview('owner','owner'),true);
console.log('PASS: synthetic preview access matrix');