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
import {
  type Config,
  TestnetRemoteConfig,
  StandaloneConfig,
} from "./config.js";
import * as api from "./api.js";
import {
  BabyHealth,
  type BabyHealthPrivateState,
  witnesses,
} from "@midnight-ntwrk/baby-contract";

let logger: Logger;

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
  1. Create child DID
  2. Generate token ID
  3. Add role token
  4. Get role token
  5. Exit
Which would you like to do? `;

const join = async (
  providers: BabyHealthProviders,
  rli: Interface,
  privateState: BabyHealthPrivateState
): Promise<DeployedBabyHealthContract> => {
  const contractAddress = await rli.question(
    "What is the contract address (in hex)? "
  );
  return await api.joinContract(providers, contractAddress, privateState);
};

const deployOrJoin = async (
  providers: BabyHealthProviders,
  rli: Interface,
  seed: string
): Promise<DeployedBabyHealthContract | null> => {
  while (true) {
    const choice = await rli.question(DEPLOY_OR_JOIN_QUESTION);

    switch (choice) {
      case "1":
        return await api.deploy(providers, {
          secretKey: stringToBytes32(seed),
        });
      case "2":
        return await join(providers, rli, { secretKey: stringToBytes32(seed) });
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
  rli: Interface,
  seed: string
): Promise<void> => {
  const babyHealthContract = await deployOrJoin(providers, rli, seed);

  if (babyHealthContract === null) {
    return;
  }

  while (true) {
    const choice = await rli.question(MAIN_LOOP_QUESTION);
    switch (choice) {
      case "1":
        const name = await rli.question("Enter name: ");
        const dob = await rli.question("Enter date of birth (YYYY-MM-DD): ");
        const gender = await rli.question("Enter gender ( male/female ): ");
        logger.info(
          `Creating child DID with name: ${name}, date of birth: ${dob}, gender: ${gender}`
        );

        await api.createChildDid(
          babyHealthContract,
          stringToBytes32(name),
          stringToBytes32(dob),
          stringToBytes32(gender)
        );
        break;
      case "2":
        const a = await rli.question("Enter Prama (recipient): ");
        const b = await rli.question("Enter Prama (role): ");
        await api.generateTokenId(
          babyHealthContract,
          stringToBytes32(a),
          stringToBytes32(b)
        );
        break;
      case "3":
        const tokenId = await rli.question("Enter token ID: ");
        const recipient = await rli.question("Enter recipient: ");
        const role = await rli.question("Enter role: ");
        const childDid = await rli.question("Enter child DID: ");
        const validUntil = await rli.question("Enter valid until: ");
        await api.addRoleToken(
          babyHealthContract,
          stringToBytes32(tokenId),
          stringToBytes32(recipient),
          stringToBytes32(role),
          stringToBytes32(childDid),
          stringToBytes32(validUntil)
        );
        break;
      case "4":
        const paramTokenId = await rli.question("Enter token ID: ");
        const roleToken = await api.getRoleToken(
          babyHealthContract,
          stringToBytes32(paramTokenId)
        );
        logger.info(`Role token: ${roleToken}`);
        break;
      // case "4":
      //   const tokenId = stringToBytes32(await rli.question("Enter token ID: "));
      //   const recipient = stringToBytes32(
      //     await rli.question("Enter recipient: ");
      //   const role = stringToBytes32(await rli.question("Enter role: ");
      //   const childDid = stringToBytes32(
      //     await rli.question("Enter child DID: ");
      //   const validUntil = stringToBytes32(
      //     await rli.question("Enter valid until: ");
      //   );
      //   await api.addRoleToken(
      //     babyHealthContract,
      //     tokenId,
      //     recipient,
      //     role,
      //     childDid,
      //     validUntil
      //   );
      //   break;
      // case "5":
      //   const paramTokenId = stringToBytes32(
      //     await rli.question("Enter token ID: ")
      //   );
      //   await api.getRoleToken(babyHealthContract, paramTokenId);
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
  if (config instanceof StandaloneConfig) {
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
          seed: "18e66828cf01e82b2dcb73159ac48cfe6abbec1e3b9887bf35178b15ccccce3d",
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

    if (config instanceof StandaloneConfig) {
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
  const wallet1 = await buildWallet(config, rli);
  const wallet = await wallet1.wallet;
  try {
    if (wallet !== null) {
      const providers = await api.configureProviders(wallet, config);
      await mainLoop(providers, rli, wallet1.seed);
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
        if (wallet !== null) {
          await wallet.close();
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
