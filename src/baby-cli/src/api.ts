import { Config, contractConfig } from "./config.js";
import { levelPrivateStateProvider } from "@midnight-ntwrk/midnight-js-level-private-state-provider";
import { indexerPublicDataProvider } from "@midnight-ntwrk/midnight-js-indexer-public-data-provider";
import { NodeZkConfigProvider } from "@midnight-ntwrk/midnight-js-node-zk-config-provider";
import { httpClientProofProvider } from "@midnight-ntwrk/midnight-js-http-client-proof-provider";
import {
  UnbalancedTransaction,
  WalletProvider,
  MidnightProvider,
  BalancedTransaction,
  FinalizedTxData,
} from "@midnight-ntwrk/midnight-js-types";
import {
  BabyHealth,
  witnesses,
  type BabyHealthPrivateState,
} from "@midnight-ntwrk/baby-contract";
import * as Rx from "rxjs";
import { CoinInfo } from "@midnight-ntwrk/ledger";
import {
  deployContract,
  findDeployedContract,
} from "@midnight-ntwrk/midnight-js-contracts";
import { type Resource, WalletBuilder } from "@midnight-ntwrk/wallet";
import { type Wallet } from "@midnight-ntwrk/wallet-api";
import { TransactionId } from "@midnight-ntwrk/ledger";
import { Transaction } from "@midnight-ntwrk/ledger";
import { Transaction as ZswapTransaction } from "@midnight-ntwrk/zswap";
import {
  getLedgerNetworkId,
  getZswapNetworkId,
} from "@midnight-ntwrk/midnight-js-network-id";
import { createBalancedTx } from "@midnight-ntwrk/midnight-js-types";
import {
  BabyHealthProviders,
  BabyHealthPrivateStateId,
  DeployedBabyHealthContract,
  BabyHealthContract,
} from "./common-types.js";
import { type Logger } from "pino";
let logger: Logger;
import { toHex } from "@midnight-ntwrk/midnight-js-utils";
import * as fs from "node:fs";
import { nativeToken } from "@midnight-ntwrk/ledger";
import { webcrypto } from "crypto";

export const configureProviders = async (
  wallet: Wallet & Resource,
  config: Config
) => {
  const walletAndMidnightProvider =
    await createWalletAndMidnightProvider(wallet);
  // const babyHealthContract = BabyHealth.Contract(BabyHealth.witnesses);
  return {
    privateStateProvider: levelPrivateStateProvider<
      typeof BabyHealthPrivateStateId
    >({
      privateStateStoreName: contractConfig.privateStateStoreName,
    }),
    publicDataProvider: indexerPublicDataProvider(
      config.indexer,
      config.indexerWS
    ),
    zkConfigProvider: new NodeZkConfigProvider<"createChildDid" | "mintRoleToken" >(
      contractConfig.zkConfigPath
    ),
    proofProvider: httpClientProofProvider(config.proofServer),
    walletProvider: walletAndMidnightProvider,
    midnightProvider: walletAndMidnightProvider,
  };
};

const createWalletAndMidnightProvider = async (
  wallet: Wallet
): Promise<WalletProvider & MidnightProvider> => {
  const state = await Rx.firstValueFrom(wallet.state());
  return {
    coinPublicKey: state.coinPublicKey,
    encryptionPublicKey: state.encryptionPublicKey,
    balanceTx(
      tx: UnbalancedTransaction,
      newCoins: CoinInfo[]
    ): Promise<BalancedTransaction> {
      return wallet
        .balanceTransaction(
          ZswapTransaction.deserialize(
            tx.serialize(getLedgerNetworkId()),
            getZswapNetworkId()
          ),
          newCoins
        )
        .then((tx) => wallet.proveTransaction(tx))
        .then((zswapTx) =>
          Transaction.deserialize(
            zswapTx.serialize(getZswapNetworkId()),
            getLedgerNetworkId()
          )
        )
        .then(createBalancedTx);
    },
    submitTx(tx: BalancedTransaction): Promise<TransactionId> {
      return wallet.submitTransaction(
        ZswapTransaction.deserialize(
          tx.serialize(getLedgerNetworkId()),
          getZswapNetworkId()
        )
      );
    },
  };
};

export const randomBytes = (length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  webcrypto.getRandomValues(bytes);
  return bytes;
};

export const babyHealthContractInstance: BabyHealthContract =
  new BabyHealth.Contract(witnesses);

export const joinContract = async (
  providers: BabyHealthProviders,
  contractAddress: string,
  privateState: BabyHealthPrivateState
): Promise<DeployedBabyHealthContract> => {
  logger.info("Joining contract...");
  const babyHealthContract = await findDeployedContract(providers, {
    contractAddress,
    contract: babyHealthContractInstance,
    privateStateId: "BabyHealthPrivateState",
    initialPrivateState: privateState,
  });
  logger.info(
    `Joined contract at address: ${babyHealthContract.deployTxData.public.contractAddress}`
  );
  return babyHealthContract;
};

export const deploy = async (
  providers: BabyHealthProviders,
  privateState: BabyHealthPrivateState
): Promise<DeployedBabyHealthContract> => {
  logger.info("Deploying baby health contract...");

  const babyHealthContract = await deployContract(providers, {
    contract: babyHealthContractInstance,
    privateStateId: "BabyHealthPrivateState",
    initialPrivateState: privateState,
  });

  logger.info(
    `Deployed contract at address: ${babyHealthContract.deployTxData.public.contractAddress}`
  );
  return babyHealthContract;
};

// export const increment = async (
//   babyHealthContract: DeployedBabyHealthContract
// ): Promise<any> => {
//   logger.info("Incrementing...");
//   const finalizedTxData = await babyHealthContract.callTx.increment();
//   logger.info(
//     `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
//   );
//   return finalizedTxData.public;
// };

export const createChildDid = async (
  babyHealthContract: DeployedBabyHealthContract,
  name: Uint8Array,
  dob: Uint8Array,
  gender: Uint8Array
): Promise<any> => {
  logger.info("Creating child DID...");
  const finalizedTxData = await babyHealthContract.callTx.createChildDid(name, dob, gender);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  if(finalizedTxData.private.output.value) {
    const childDid = finalizedTxData.private.output.value[0];
    const childDidHex = Buffer.from(childDid).toString('hex');
    logger.info("Created child DID: ", finalizedTxData.private.output.value);
  }

  return finalizedTxData.public;
};

// Role token functions
export const mintRoleToken = async (
  babyHealthContract: DeployedBabyHealthContract,
  recipient: Uint8Array,
  role: Uint8Array,
  childDid: Uint8Array,
): Promise<any> => {
  logger.info(`Minting role token for ${recipient} with role ${role}...`);
  
  const finalizedTxData = await babyHealthContract.callTx.mintRoleToken(
    recipient,
    role,
    childDid,
  );
  
  logger.info(
    `Role token minted. Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );
  
  // Extract and convert the token ID from Uint8Array to readable format
  if (finalizedTxData.private?.output?.value) {
    const tokenIdBytes = finalizedTxData.private.output.value[0]; // Get first element from array
    const tokenIdHex = Buffer.from(tokenIdBytes).toString('hex');
    const tokenIdBase64 = Buffer.from(tokenIdBytes).toString('base64');
    
    logger.info(`✅ Role Token Minted Successfully!`);
    logger.info(`Token ID (Hex): ${tokenIdHex}`);
    logger.info(`Transaction ID: ${finalizedTxData.public.txId}`);
    logger.info(`Block Height: ${finalizedTxData.public.blockHeight}`);
  }
  
  return {
    ...finalizedTxData.public,
    tokenId: finalizedTxData.private?.output?.value ? 
      Buffer.from(finalizedTxData.private.output.value[0]).toString('hex') : null
  };
};

export const streamToString = async (
  stream: fs.ReadStream
): Promise<string> => {
  const chunks: Buffer[] = [];
  return await new Promise((resolve, reject) => {
    stream.on("data", (chunk) =>
      chunks.push(
        typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk
      )
    );
    stream.on("error", (err) => {
      reject(err);
    });
    stream.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
};

export const isAnotherChain = async (wallet: Wallet, offset: number) => {
  await waitForSyncProgress(wallet);
  // Here wallet does not expose the offset block it is synced to, that is why this workaround
  const walletOffset = Number(JSON.parse(await wallet.serializeState()).offset);
  if (walletOffset < offset - 1) {
    logger.info(
      `Your offset offset is: ${walletOffset} restored offset: ${offset} so it is another chain`
    );
    return true;
  } else {
    logger.info(
      `Your offset offset is: ${walletOffset} restored offset: ${offset} ok`
    );
    return false;
  }
};

export const waitForSync = (wallet: Wallet) =>
  Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(5_000),
      Rx.tap((state) => {
        const applyGap = state.syncProgress?.lag.applyGap ?? 0n;
        const sourceGap = state.syncProgress?.lag.sourceGap ?? 0n;
        logger.info(
          `Waiting for funds. Backend lag: ${sourceGap}, wallet lag: ${applyGap}, transactions=${state.transactionHistory.length}`
        );
      }),
      Rx.filter((state) => {
        // Let's allow progress only if wallet is synced fully
        return state.syncProgress !== undefined && state.syncProgress.synced;
      })
    )
  );

export const waitForSyncProgress = async (wallet: Wallet) =>
  await Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(5_000),
      Rx.tap((state) => {
        const applyGap = state.syncProgress?.lag.applyGap ?? 0n;
        const sourceGap = state.syncProgress?.lag.sourceGap ?? 0n;
        logger.info(
          `Waiting for funds. Backend lag: ${sourceGap}, wallet lag: ${applyGap}, transactions=${state.transactionHistory.length}`
        );
      }),
      Rx.filter((state) => {
        // Let's allow progress only if syncProgress is defined
        return state.syncProgress !== undefined;
      })
    )
  );

export const waitForFunds = (wallet: Wallet) =>
  Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(10_000),
      Rx.tap((state) => {
        const applyGap = state.syncProgress?.lag.applyGap ?? 0n;
        const sourceGap = state.syncProgress?.lag.sourceGap ?? 0n;
        logger.info(
          `Waiting for funds. Backend lag: ${sourceGap}, wallet lag: ${applyGap}, transactions=${state.transactionHistory.length}`
        );
      }),
      Rx.filter((state) => {
        // Let's allow progress only if wallet is synced
        return state.syncProgress?.synced === true;
      }),
      Rx.map((s) => s.balances[nativeToken()] ?? 0n),
      Rx.filter((balance) => balance > 0n)
    )
  );

export const buildWalletAndWaitForFunds = async (
  { indexer, indexerWS, node, proofServer }: Config,
  seed: string,
  filename: string
): Promise<Wallet & Resource> => {
  const directoryPath = process.env.SYNC_CACHE;
  let wallet: Wallet & Resource;
  if (directoryPath !== undefined) {
    if (fs.existsSync(`${directoryPath}/${filename}`)) {
      logger.info(
        `Attempting to restore state from ${directoryPath}/${filename}`
      );
      try {
        const serializedStream = fs.createReadStream(
          `${directoryPath}/${filename}`,
          "utf-8"
        );
        const serialized = await streamToString(serializedStream);
        serializedStream.on("finish", () => {
          serializedStream.close();
        });
        wallet = await WalletBuilder.restore(
          indexer,
          indexerWS,
          proofServer,
          node,
          seed,
          serialized,
          "info"
        );
        wallet.start();
        const stateObject = JSON.parse(serialized);
        if (
          (await isAnotherChain(wallet, Number(stateObject.offset))) === true
        ) {
          logger.warn("The chain was reset, building wallet from scratch");
          wallet = await WalletBuilder.buildFromSeed(
            indexer,
            indexerWS,
            proofServer,
            node,
            seed,
            getZswapNetworkId(),
            "info"
          );
          wallet.start();
        } else {
          const newState = await waitForSync(wallet);
          // allow for situations when there's no new index in the network between runs
          if (newState.syncProgress?.synced) {
            logger.info("Wallet was able to sync from restored state");
          } else {
            logger.info(`Offset: ${stateObject.offset}`);
            logger.info(
              `SyncProgress.lag.applyGap: ${newState.syncProgress?.lag.applyGap}`
            );
            logger.info(
              `SyncProgress.lag.sourceGap: ${newState.syncProgress?.lag.sourceGap}`
            );
            logger.warn(
              "Wallet was not able to sync from restored state, building wallet from scratch"
            );
            wallet = await WalletBuilder.buildFromSeed(
              indexer,
              indexerWS,
              proofServer,
              node,
              seed,
              getZswapNetworkId(),
              "info"
            );
            wallet.start();
          }
        }
      } catch (error: unknown) {
        if (typeof error === "string") {
          logger.error(error);
        } else if (error instanceof Error) {
          logger.error(error.message);
        } else {
          logger.error(error);
        }
        logger.warn(
          "Wallet was not able to restore using the stored state, building wallet from scratch"
        );
        wallet = await WalletBuilder.buildFromSeed(
          indexer,
          indexerWS,
          proofServer,
          node,
          seed,
          getZswapNetworkId(),
          "info"
        );
        wallet.start();
      }
    } else {
      logger.info("Wallet save file not found, building wallet from scratch");
      wallet = await WalletBuilder.buildFromSeed(
        indexer,
        indexerWS,
        proofServer,
        node,
        seed,
        getZswapNetworkId(),
        "info"
      );
      wallet.start();
    }
  } else {
    logger.info(
      "File path for save file not found, building wallet from scratch"
    );
    wallet = await WalletBuilder.buildFromSeed(
      indexer,
      indexerWS,
      proofServer,
      node,
      seed,
      getZswapNetworkId(),
      "info"
    );
    wallet.start();
  }

  const state = await Rx.firstValueFrom(wallet.state());
  logger.info(`Your wallet seed is: ${seed}`);
  logger.info(`Your wallet address is: ${state.address}`);
  let balance = state.balances[nativeToken()];
  if (balance === undefined || balance === 0n) {
    logger.info(`Your wallet balance is: 0`);
    logger.info(`Waiting to receive tokens...`);
    balance = await waitForFunds(wallet);
  }
  logger.info(`Your wallet balance is: ${balance}`);
  return wallet;
};

export const buildFreshWallet = async (
  config: Config
): Promise<Wallet & Resource> =>
  await buildWalletAndWaitForFunds(config, toHex(randomBytes(32)), "");

export function setLogger(_logger: Logger) {
  logger = _logger;
}
