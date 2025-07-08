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
    zkConfigProvider: new NodeZkConfigProvider<
      | "createChildId"
      | "generateNFTId"
      | "generateRoleBasedNFT"
      | "getRoleFromNFT"
      | "generateCSet"
      | "getAESKeyFromCSet"
      | "generateAccessPolicy"
      | "getRangeFromAccessPolicy"
      | "generateDatum"
      | "getDataFromDatum"
    >(contractConfig.zkConfigPath),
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
  } as WalletProvider & MidnightProvider;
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
    args: [randomBytes(32)], // initNonce parameter -- according to contructor
  });

  logger.info(
    `Deployed contract at address: ${babyHealthContract.deployTxData.public.contractAddress}`
  );
  return babyHealthContract;
};

export const createChildId = async (
  babyHealthContract: DeployedBabyHealthContract,
  name: Uint8Array,
  dob: Uint8Array,
  gender: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Creating child ID...");
  const finalizedTxData = await babyHealthContract.callTx.createChildId(
    name,
    dob,
    gender
  );
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  // Extract and display the child ID
  if (
    finalizedTxData.private &&
    finalizedTxData.private.output &&
    finalizedTxData.private.output.value
  ) {
    const childId = finalizedTxData.private.output.value[0];
    if (childId instanceof Uint8Array) {
      const childIdHex = toHex(childId);
      logger.info("✅ Child ID created successfully!");
      logger.info(`📋 Child ID: ${childIdHex}`);
    }
  }
  return finalizedTxData.public;
};

export const generateNFTId = async (
  babyHealthContract: DeployedBabyHealthContract,
  recipient: Uint8Array,
  role: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Generating NFT ID...");
  const finalizedTxData = await babyHealthContract.callTx.generateNFTId(
    recipient,
    role
  );
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  if (
    finalizedTxData.private &&
    finalizedTxData.private.output &&
    finalizedTxData.private.output.value
  ) {
    const nftId = finalizedTxData.private.output.value[0];
    if (nftId instanceof Uint8Array) {
      const nftIdHex = toHex(nftId);
      logger.info("✅ NFT ID generated successfully!");
      logger.info(`📋 NFT ID: ${nftIdHex}`);
    } else {
      logger.info("No NFT ID found");
    }
  }

  return finalizedTxData.public;
};

export const generateRoleBasedNFT = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array,
  recipient: Uint8Array,
  role: Uint8Array,
  childId: Uint8Array,
  validUntil: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Generating role-based NFT...");
  const finalizedTxData = await babyHealthContract.callTx.generateRoleBasedNFT(
    nftId,
    childId,
    recipient,
    role,
    validUntil
  );
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );
  if (
    finalizedTxData.private &&
    finalizedTxData.private.output &&
    finalizedTxData.private.output.value
  ) {
    const createdNftId = finalizedTxData.private.output.value[0];
    if (createdNftId instanceof Uint8Array) {
      const createdNftIdHex = toHex(createdNftId);
      logger.info("✅ Role-based NFT generated successfully!");
      logger.info(`📋 Role-based NFT ID: ${createdNftIdHex}`);
    } else {
      // logger.info("No role-based NFT ID found");
    }
  }
  return finalizedTxData.public;
};

export const getRoleFromNFT = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Getting role-based NFT...");
  const finalizedTxData = await babyHealthContract.callTx.getRoleFromNFT(nftId);

  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  // Extract and display the role-based NFT
  if (
    finalizedTxData.private &&
    finalizedTxData.private.output &&
    finalizedTxData.private.output.value
  ) {
    const roleNFT = finalizedTxData.private.output.value[0];

    logger.info("---------------------- ");
    logger.info("Role-Based NFT Data:");

    if (Array.isArray(finalizedTxData.private.output.value)) {
      const values = finalizedTxData.private.output.value;
      formatRoleBasedNFTData(values);
    }

    logger.info("---------------------- ");
  } else {
    logger.info("No role-based NFT data found");
  }

  return finalizedTxData.public;
};

export const generateCSet = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array,
  AESkey: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Generating CSet...");
  const finalizedTxData = await babyHealthContract.callTx.generateCSet(nftId, AESkey);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );
  return finalizedTxData.public;
};

export const getAESKeyFromCSet = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Getting CSet from NFT...");
  const finalizedTxData = await babyHealthContract.callTx.getAESKeyFromCSet(nftId);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  if (finalizedTxData.private?.output?.value) {
    logger.info("📋 AES Key Details:");
    logger.info("=".repeat(50));
    
    // Try to extract the AES key from the data
    const values = finalizedTxData.private.output.value;
    
    if (Array.isArray(values) && values.length > 0) {
      // Log all available values for debugging
      logger.info(`Found ${values.length} values in the output`);
      
      values.forEach((value, index) => {
        if (value instanceof Uint8Array) {
          const hexValue = toHex(value);
          const stringValue = bytesToString(value);
          
          logger.info(`Value [${index}]:`);
          logger.info(`  Hex: ${hexValue}`);
          logger.info(`  String: "${stringValue}"`);
          logger.info(`  Length: ${value.length} bytes`);
          logger.info("");
        } else {
          logger.info(`Value [${index}]: ${value}`);
        }
      });
      
      // Try to identify the AES key (usually the first or second value)
      const aesKey = values[0] || values[1];
      if (aesKey instanceof Uint8Array) {
        logger.info("✅ Extracted AES Key:");
        logger.info(`  Hex: ${toHex(aesKey)}`);
        logger.info(`  String: "${bytesToString(aesKey)}"`);
        logger.info(`  Length: ${aesKey.length} bytes`);
      }
    } else {
      logger.info("No valid AES key data found");
    }
    
    logger.info("=".repeat(50));
  } else {
    logger.info("No private output data found");
  }

  return finalizedTxData.public;
};

export const generateAccessPolicy = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array,
  rights: Uint8Array,
  expiry: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Generating Access Policy..."); 
  const finalizedTxData = await babyHealthContract.callTx.generateAccessPolicy(nftId, rights, expiry);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );
  return finalizedTxData.public;
};

export const getRangeFromAccessPolicy = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Getting Access Policy from NFT...");
  const finalizedTxData = await babyHealthContract.callTx.getRangeFromAccessPolicy(nftId);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  if (finalizedTxData.private?.output?.value) {
    logger.info("📋 Access Policy Details:");
    logger.info("=".repeat(50));
    
    // Try to extract the AES key from the data
    const values = finalizedTxData.private.output.value;
    
    if (Array.isArray(values) && values.length > 0) {
      // Log all available values for debugging
      logger.info(`Found ${values.length} values in the output`);
      
      values.forEach((value, index) => {
        if (value instanceof Uint8Array) {
          const hexValue = toHex(value);
          const stringValue = bytesToString(value);
          
          logger.info(`Value [${index}]:`);
          logger.info(`  Hex: ${hexValue}`);
          logger.info(`  String: "${stringValue}"`);
          logger.info(`  Length: ${value.length} bytes`);
          logger.info("");
        } else {
          logger.info(`Value [${index}]: ${value}`);
        }
      });
      
      // Try to identify the AES key (usually the first or second value)
      const accessPolicy = values[0] || values[1];
      if (accessPolicy instanceof Uint8Array) {
        logger.info("✅ Extracted Access Policy:");
        logger.info(`  Hex: ${toHex(accessPolicy)}`);
        logger.info(`  String: "${bytesToString(accessPolicy)}"`);
        logger.info(`  Length: ${accessPolicy.length} bytes`);
      }
    } else {
      logger.info("No valid Access Policy data found");
    }
    
    logger.info("=".repeat(50));
  } else {
    logger.info("No private output data found");
  }
  return finalizedTxData.public;
};

export const generateDatum = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array,
  CID: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Generating Data...");
  const finalizedTxData = await babyHealthContract.callTx.generateDatum(nftId, CID);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );
  return finalizedTxData.public;
};

export const getDataFromDatum = async (
  babyHealthContract: DeployedBabyHealthContract,
  nftId: Uint8Array
): Promise<FinalizedTxData> => {
  logger.info("Getting Datum from NFT...");
  const finalizedTxData = await babyHealthContract.callTx.getDataFromDatum(nftId);
  logger.info(
    `Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`
  );

  if (finalizedTxData.private?.output?.value) {
    logger.info("📋 Datum Details:");
    logger.info("=".repeat(50));
    
    // Try to extract the AES key from the data
    const values = finalizedTxData.private.output.value;
    
    if (Array.isArray(values) && values.length > 0) {
      // Log all available values for debugging
      logger.info(`Found ${values.length} values in the output`);
      
      values.forEach((value, index) => {
        if (value instanceof Uint8Array) {
          const hexValue = toHex(value);
          const stringValue = bytesToString(value);
          
          logger.info(`Value [${index}]:`);
          logger.info(`  Hex: ${hexValue}`);
          logger.info(`  String: "${stringValue}"`);
          logger.info(`  Length: ${value.length} bytes`);
          logger.info("");
        } else {
          logger.info(`Value [${index}]: ${value}`);
        }
      });
      
      // Try to identify the AES key (usually the first or second value)
      const datum = values[0] || values[1];
      if (datum instanceof Uint8Array) {
        logger.info("✅ Extracted Datum:");
        logger.info(`  Hex: ${toHex(datum)}`);
        logger.info(`  String: "${bytesToString(datum)}"`);
        logger.info(`  Length: ${datum.length} bytes`);
      }
    } else {
      logger.info("No valid Datum data found");
    }
    
    logger.info("=".repeat(50));
  } else {
    logger.info("No private output data found");
  }

  return finalizedTxData.public;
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

// Utility function to convert hex bytes to string
const hexToString = (hex: string): string => {
  try {
    // Remove any '0x' prefix if present
    const cleanHex = hex.startsWith("0x") ? hex.slice(2) : hex;

    // Convert hex to bytes and then to string
    const bytes = new Uint8Array(
      cleanHex.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
    );

    // Convert to string and trim null bytes
    const str = new TextDecoder().decode(bytes);
    return str.replace(/\0/g, "").trim();
  } catch (error) {
    return hex; // Return original hex if conversion fails
  }
};

// Utility function to convert Uint8Array to string
const bytesToString = (bytes: Uint8Array): string => {
  try {
    // Find the first null byte to determine the actual data length
    let dataLength = bytes.length;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) {
        dataLength = i;
        break;
      }
    }

    // Only decode the actual data portion
    const actualData = bytes.slice(0, dataLength);
    const str = new TextDecoder().decode(actualData);
    return str;
  } catch (error) {
    return toHex(bytes); // Return hex if conversion fails
  }
};

// Helper function to format role token data
const formatRoleBasedNFTData = (values: any[]): void => {
  if (values.length >= 4) {
    const fieldNames = ["Child ID", "Recipient", "Role", "Valid Until"];

    logger.info("📋 Role Token Details:");
    logger.info("=".repeat(50));

    values.forEach((value, index) => {
      if (index < fieldNames.length) {
        const fieldName = fieldNames[index];
        if (value instanceof Uint8Array) {
          const hexValue = toHex(value);
          const stringValue = bytesToString(value);

          logger.info(`${fieldName}:`);
          logger.info(`  Full Hex (32 bytes): ${hexValue}`);
          logger.info(`  Decoded String: "${stringValue}"`);
          logger.info(`  String Length: ${stringValue.length} characters`);

          // Add some context based on field type
          if (fieldName === "Valid Until" && stringValue) {
            try {
              const date = new Date(stringValue);
              if (!isNaN(date.getTime())) {
                logger.info(`  Parsed Date: ${date.toLocaleDateString()}`);
              }
            } catch (e) {
              // Ignore date parsing errors
            }
          }
        } else {
          logger.info(`${fieldName}: ${value}`);
        }
        logger.info(""); // Empty line for readability
      }
    });
  } else {
    // Fallback for unexpected data structure
    logger.info("📋 Role Token Data (Raw):");
    values.forEach((value, index) => {
      if (value instanceof Uint8Array) {
        const hexValue = toHex(value);
        const stringValue = bytesToString(value);
        logger.info(`[${index}]: ${hexValue} (string: "${stringValue}")`);
      } else {
        logger.info(`[${index}]: ${value}`);
      }
    });
  }
};

const fromCSet = (values: any[]): void => {
  const fieldNames = ["AESKey"];
  logger.info("📋 C-Set Details:");
  logger.info("=".repeat(50));
  values.forEach((v, i) => {
    if (i < fieldNames.length ){
      const field = fieldNames[i];
      const value = values[i];
      const hex = toHex(value);
      const str = bytesToString(value);      // just in case it’s printable
      logger.info(`${field}:`);
      logger.info(`  Hex (32 bytes): ${hex}`);
      logger.info(`  UTF-8 string : "${str}"`);
      logger.info(`  Length       : ${value.length} bytes\n`);
    }
  });
};
