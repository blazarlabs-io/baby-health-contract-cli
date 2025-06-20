import { type Resource } from "@midnight-ntwrk/wallet";
import { type Wallet } from "@midnight-ntwrk/wallet-api/dist/wallet";
import { stdin as input, stdout as output } from "node:process";
import { createInterface, type Interface } from "node:readline/promises";
import { type Logger } from "pino";
import {
  type StartedDockerComposeEnvironment,
  type DockerComposeEnvironment,
} from "testcontainers";
import {
  type BabyHealthProviders,
  type DeployedBabyHealthContract,
} from "./common-types.js";
import { type Config, TestnetRemoteConfig } from "./config.js";
import * as api from "./api.js";

let logger: Logger;

/**
 * This seed gives access to tokens minted in the genesis block of a local development node - only
 * used in standalone networks to build a wallet with initial funds.
 */
const GENESIS_MINT_WALLET_SEED =
  "0000000000000000000000000000000000000000000000000000000000000001";

const DEPLOY_OR_JOIN_QUESTION = `
You can do one of the following:
  1. Deploy a new baby health contract
  2. Join an existing baby health contract
  3. Exit
Which would you like to do? `;

const MAIN_LOOP_QUESTION = `
You can do one of the following:
  1. Increment counter
  2. Display the current ledger state (known by everyone)
  3. Display the current private state (known only to this DApp instance)
  4. Display the current derived state (known only to this DApp instance)
  5. Exit
Which would you like to do? `;

const join = async (
  providers: BabyHealthProviders,
  rli: Interface
): Promise<DeployedBabyHealthContract> => {
  const contractAddress = await rli.question(
    "What is the contract address (in hex)? "
  );
  return await api.joinContract(providers, contractAddress);
};

const deployOrJoin = async (
  providers: BabyHealthProviders,
  rli: Interface
): Promise<DeployedBabyHealthContract | null> => {
  while (true) {
    const choice = await rli.question(DEPLOY_OR_JOIN_QUESTION);
    switch (choice) {
      case "1":
        return await api.deploy(providers, { privateBaby: 0n });
      case "2":
        return await join(providers, rli);
      case "3":
        logger.info("Exiting...");
        return null;
      default:
        logger.error(`Invalid choice: ${choice}`);
    }
  }
};

const stringToBytes32 = (str: string): Uint8Array => {
  const byteLength = 32;
  const bytes = new Uint8Array(byteLength);

  // Convert string to bytes and fill the initial part of the array
  for (let i = 0; i < str.length && i < byteLength; i++) {
    bytes[i] = str.charCodeAt(i);
  }

  return bytes;
};

const mainLoop = async (
  providers: BabyHealthProviders,
  rli: Interface
  // seed: string
): Promise<void> => {
  const babyHealthContract = await deployOrJoin(providers, rli);
  if (babyHealthContract === null) {
    return;
  }
  while (true) {
    const choice = await rli.question(MAIN_LOOP_QUESTION);
    switch (choice) {
      case "1":
        await api.increment(babyHealthContract);
        break;
      // case "2":
      //   await displayLedgerState(providers, babyHealthContract, logger);
      //   break;
      // case "3":
      //   await displayPrivateState(providers, logger);
      //   break;
      // case "4":
      //   displayDerivedState(currentState, logger);
      //   break;
      case "5":
        logger.info("Exiting...");
        return;
      default:
        logger.error(`Invalid choice: ${choice}`);
    }
  }
};

const buildWalletFromSeed = async (
  config: Config,
  rli: Interface
): Promise<Wallet & Resource> => {
  const seed = await rli.question("Enter your wallet seed: ");
  return await api.buildWalletAndWaitForFunds(config, seed, "");
};

const WALLET_LOOP_QUESTION = `
You can do one of the following:
  1. Build a fresh wallet
  2. Build wallet from a seed
  3. Exit
Which would you like to do? `;

const buildWallet = async (
  config: Config,
  rli: Interface
): Promise<{ wallet: Promise<(Wallet & Resource) | null>; seed: string }> => {
  if (config instanceof TestnetRemoteConfig) {
    return {
      wallet: api.buildWalletAndWaitForFunds(
        config,
        GENESIS_MINT_WALLET_SEED,
        ""
      ),
      seed: GENESIS_MINT_WALLET_SEED,
    };
  }
  while (true) {
    const choice = await rli.question(WALLET_LOOP_QUESTION);
    switch (choice) {
      case "1":
        return {
          wallet: api.buildFreshWallet(config),
          seed: GENESIS_MINT_WALLET_SEED,
        };
      case "2":
        return {
          wallet: buildWalletFromSeed(config, rli),
          seed: "ff742aacd52bfa76b791ab6f5a35f540c0becc6bf4e551e655cdb81832b1ff6c",
        };
      case "3":
        logger.info("Exiting...");
        return { wallet: Promise.resolve(null), seed: "" };
      default:
        logger.error(`Invalid choice: ${choice}`);
    }
  }
};

const mapContainerPort = (
  env: StartedDockerComposeEnvironment,
  url: string,
  containerName: string
) => {
  const mappedUrl = new URL(url);
  const container = env.getContainer(containerName);

  mappedUrl.port = String(container.getFirstMappedPort());

  return mappedUrl.toString().replace(/\/+$/, "");
};

export const run = async (
  config: Config,
  _logger: Logger,
  dockerEnv?: DockerComposeEnvironment
): Promise<void> => {
  logger = _logger;
  api.setLogger(_logger);
  const rli = createInterface({ input, output, terminal: true });
  let env;
  if (dockerEnv !== undefined) {
    env = await dockerEnv.up();

    if (config instanceof TestnetRemoteConfig) {
      config.indexer = mapContainerPort(env, config.indexer, "baby-indexer");
      config.indexerWS = mapContainerPort(
        env,
        config.indexerWS,
        "baby-indexer"
      );
      config.node = mapContainerPort(env, config.node, "baby-node");
      config.proofServer = mapContainerPort(
        env,
        config.proofServer,
        "baby-proof-server"
      );
    }
  }
  const wallet = await buildWallet(config, rli);
  try {
    if (wallet.wallet !== null) {
      const actualWallet = await wallet.wallet;
      if (actualWallet !== null) {
        const providers = await api.configureProviders(actualWallet, config);
        await mainLoop(providers, rli);
      }
    }
  } catch (e) {
    if (e instanceof Error) {
      logger.error(`Found error '${e.message}'`);
      logger.info("Exiting...");
      logger.debug(`${e.stack}`);
    } else {
      throw e;
    }
  } finally {
    try {
      rli.close();
      rli.removeAllListeners();
    } catch (e) {
      logger.error(`Error closing readline interface: ${e}`);
    } finally {
      try {
        if (wallet.wallet !== null) {
          const actualWallet = await wallet.wallet;
          if (actualWallet !== null) {
            await actualWallet.close();
          }
        }
      } catch (e) {
        logger.error(`Error closing wallet: ${e}`);
      } finally {
        try {
          if (env !== undefined) {
            await env.down();
            logger.info("Goodbye");
          }
        } catch (e) {
          logger.error(`Error shutting down docker environment: ${e}`);
        }
      }
    }
  }
};

// import { type Resource } from '@midnight-ntwrk/wallet';
// import { type Wallet } from '@midnight-ntwrk/wallet-api';
// import { stdin as input, stdout as output } from 'node:process';
// import { createInterface, type Interface } from 'node:readline/promises';
// import { type Logger } from 'pino';
// import { type StartedDockerComposeEnvironment, type DockerComposeEnvironment } from 'testcontainers';
// import { type BabyHealthProviders, type BabyHealthContract, type State } from './common-types';
// import { type Config, StandaloneConfig } from './config';
// import * as api from './api';
// import { BabyHealth, type BabyHealthPrivateState, witnesses } from '@midnight-ntwrk/baby-contract';
// import { createReadlineInterface, type ReadlineInterface } from './readline';
// import { logger } from './logger';
// import { type Observable } from 'rxjs';
// import { type PrivateStateProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type PublicDataProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
// import { type ProofProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type WalletProvider, type MidnightProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type Contract } from '@midnight-ntwrk/midnight-js-types';
// import * as readline from 'node:readline';

// /**
//  * This seed gives access to tokens minted in the genesis block of a local development node - only
//  * used in standalone networks to build a wallet with initial funds.
//  */
// const GENESIS_MINT_WALLET_SEED = '0000000000000000000000000000000000000000000000000000000000000001';

// const DEPLOY_OR_JOIN_QUESTION = `
// You can do one of the following:
//   1. Deploy a new medical contract
//   2. Join an existing medical contract
//   3. Exit
// Which would you like to do? `;

// const MAIN_LOOP_QUESTION = `
// You can do one of the following:
//   1. Record submission
//   2. Grant permission
//   3. Revoke permission
//   4. Create did
//   5. Get mapping key
//   6. Display the current ledger state (known by everyone)
//   7. Display the current private state (known only to this DApp instance)
//   8. Display the current derived state (known only to this DApp instance)
//   9. Exit
// Which would you like to do? `;

// const join = async (providers: BabyHealthProviders, rli: Interface, privateState: BabyHealthPrivateState): Promise<DeployedBabyHealthContract> => {
//   const contractAddress = await rli.question('What is the contract address (in hex)? ');
//   return await api.joinContract(providers, contractAddress, privateState);
// };

// const deployOrJoin = async (providers: BabyHealthProviders, rli: Interface, seed: string): Promise<DeployedBabyHealthContract | null> => {
//   while (true) {
//     const choice = await rli.question(DEPLOY_OR_JOIN_QUESTION);
//     switch (choice) {
//       case '1':
//         return await api.deploy(providers, { secretKey: stringToBytes32(seed) });
//       case '2':
//         return await join(providers, rli, { secretKey: stringToBytes32(seed) });
//       case '3':
//         logger.info('Exiting...');
//         return null;
//       default:
//         logger.error(`Invalid choice: ${choice}`);
//     }
//   }
// };

// function stringToBytes32(str: string): Uint8Array {
//   const bytes = new Uint8Array(32);
//   const encoder = new TextEncoder();
//   const encoded = encoder.encode(str);
//   bytes.set(encoded.slice(0, 32));
//   return bytes;
// }

// async function mainLoop(providers: BabyHealthProviders, rli: readline.Interface): Promise<void> {
//   while (true) {
//     const answer = await new Promise<string>((resolve) => {
//       rli.question('What would you like to do? (record, grant, revoke, did, key, exit): ', resolve);
//     });

//     switch (answer.toLowerCase()) {
//       case 'record':
//         const data = await new Promise<string>((resolve) => {
//           rli.question('Enter data to record: ', resolve);
//         });
//         await api.recordSubmission(providers, 'contract-address', data);
//         break;

//       case 'grant':
//         const targetAddress = await new Promise<string>((resolve) => {
//           rli.question('Enter target address: ', resolve);
//         });
//         await api.grantPermission(providers, 'contract-address', targetAddress);
//         break;

//       case 'revoke':
//         const revokeAddress = await new Promise<string>((resolve) => {
//           rli.question('Enter address to revoke: ', resolve);
//         });
//         await api.revokePermission(providers, 'contract-address', revokeAddress);
//         break;

//       case 'did':
//         await api.createDID(providers, 'contract-address');
//         break;

//       case 'key':
//         await api.getMappingKey(providers, 'contract-address');
//         break;

//       case 'exit':
//         return;

//       default:
//         logger.warn('Invalid option. Please try again.');
//     }
//   }
// }

// const buildWalletFromSeed = async (config: Config, rli: Interface): Promise<Wallet & Resource> => {
//   const seed = await rli.question('Enter your wallet seed: ');
//   return await api.buildWalletAndWaitForFunds(config, seed, '');
// };

// const WALLET_LOOP_QUESTION = `
// You can do one of the following:
//   1. Build a fresh wallet
//   2. Build wallet from a seed
//   3. Exit
// Which would you like to do? `;

// const buildWallet = async (config: Config, rli: Interface): Promise<{ wallet: Promise<(Wallet & Resource) | null>; seed: string; }> => {
//   if (config instanceof StandaloneConfig) {
//     return { wallet: api.buildWalletAndWaitForFunds(config, GENESIS_MINT_WALLET_SEED, ''), seed: GENESIS_MINT_WALLET_SEED }
//   }
//   while (true) {
//     const choice = await rli.question(WALLET_LOOP_QUESTION);
//     switch (choice) {
//       case '1':
//         return { wallet: api.buildFreshWallet(config), seed: GENESIS_MINT_WALLET_SEED }
//       case '2':
//         return { wallet: buildWalletFromSeed(config, rli), seed: "ff742aacd52bfa76b791ab6f5a35f540c0becc6bf4e551e655cdb81832b1ff6c" };
//       case '3':
//         logger.info('Exiting...');
//         return { wallet: Promise.resolve(null), seed: "" };
//       default:
//         logger.error(`Invalid choice: ${choice}`);
//     }
//   }
// };

// const mapContainerPort = (env: StartedDockerComposeEnvironment, url: string, containerName: string) => {
//   const mappedUrl = new URL(url);
//   const container = env.getContainer(containerName);

//   mappedUrl.port = String(container.getFirstMappedPort());

//   return mappedUrl.toString().replace(/\/+$/, '');
// };

// export const run = async (config: Config, _logger: Logger, dockerEnv?: DockerComposeEnvironment): Promise<void> => {
//   api.setLogger(_logger);
//   const rli = createInterface({ input, output, terminal: true });
//   let env;
//   if (dockerEnv !== undefined) {
//     env = await dockerEnv.up();

//     if (config instanceof StandaloneConfig) {
//       config.indexer = mapContainerPort(env, config.indexer, 'medical-indexer');
//       config.indexerWS = mapContainerPort(env, config.indexerWS, 'medical-indexer');
//       config.node = mapContainerPort(env, config.node, 'medical-node');
//       config.proofServer = mapContainerPort(env, config.proofServer, 'medical-proof-server');
//     }
//   }
//   const wallet1 = await buildWallet(config, rli);
//   const wallet = await wallet1.wallet;
//   try {
//     if (wallet !== null) {
//       const providers = await api.configureProviders(wallet, config);
//       await mainLoop(providers, rli);
//     }
//   } catch (e) {
//     if (e instanceof Error) {
//       logger.error(`Found error '${e.message}'`);
//       logger.info('Exiting...');
//       logger.debug(`${e.stack}`);
//     } else {
//       throw e;
//     }
//   } finally {
//     try {
//       rli.close();
//       rli.removeAllListeners();
//     } catch (e) {
//       logger.error(`Error closing readline interface: ${e}`);
//     } finally {
//       try {
//         if (wallet !== null) {
//           await wallet.close();
//         }
//       } catch (e) {
//         logger.error(`Error closing wallet: ${e}`);
//       } finally {
//         try {
//           if (env !== undefined) {
//             await env.down();
//             logger.info('Goodbye');
//           }
//         } catch (e) {
//           logger.error(`Error shutting down docker environment: ${e}`);
//         }
//       }
//     }
//   }
// };

// export async function startCLI(): Promise<void> {
//   const rli = readline.createInterface({
//     input: process.stdin,
//     output: process.stdout,
//   });

//   try {
//     const providers = await createProviders({
//       privateStateStoreName: 'baby-health',
//       zkConfigPath: 'zk-config',
//     });

//     await mainLoop(providers, rli);
//   } finally {
//     rli.close();
//   }
// }
