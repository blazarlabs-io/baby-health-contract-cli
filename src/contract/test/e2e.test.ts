import { Midnight, Wallet } from '@midnight-network/sdk';
import { expect } from '@jest/globals';
import { parent, peds, researcher, CHILD_DID } from './utils';

let md: Midnight;

beforeAll(async () => {
  md = await Midnight.init({ url: 'http://localhost:8090' });
});

test('parent can decrypt HR data', async () => {
  // 1. Parent posts a datum
  const cid = '0xCID1'; const hash = '0xHASH1';
  await md.call(parent, 'datum_anchor', 'post_datum',
                ['hr_data', cid, hash, Date.now()]);

  // 2. Parent should own decryption key (mock check)
  const can = await md.call(parent, 'confidentiality_access',
                            'has_access', [CHILD_DID, 'custodian']);
  expect(can).toBe(true);
});

test('pediatrician requires RoleToken', async () => {
  await md.call(parent, 'role_token', 'mint_role',
               [peds.address, 'pediatrician', CHILD_DID, Date.now()+3.15e7]);

  const can = await md.call(peds, 'confidentiality_access',
                            'has_access', [CHILD_DID, 'pediatrician']);
  expect(can).toBe(true);
});

test('researcher gets ZK proof without raw HR', async () => {
  const ok = await md.call(researcher, 'zk_research_proof',
                           'prove_heart_rate_over',
                           [CHILD_DID, 160, '0xHASH1', '0xCID1'],
                           { witness: { max_heart_rate: 174 } });
  expect(ok).toBe(true);
});

test('custody rotation invalidates old parent', async () => {
  await md.call(parent, 'custody_rotation', 'rotate_custody',
               [CHILD_DID, researcher.address, '0xNEWKEY', Date.now()+3.15e7]);

  const stillHas = await md.call(parent, 'confidentiality_access',
                                 'has_access', [CHILD_DID, 'custodian']);
  expect(stillHas).toBe(false);
});
