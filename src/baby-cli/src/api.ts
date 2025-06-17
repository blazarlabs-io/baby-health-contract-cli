/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { type ContractAddress } from '@midnight-ntwrk/compact-runtime';
import { Baby } from '../../../contract/dist';
import { type BabyHealthPrivateState, witnesses } from '@midnight-ntwrk/baby-contract';
import { type CoinInfo, nativeToken, Transaction, type TransactionId } from '@midnight-ntwrk/ledger';
import { deployContract, findDeployedContract } from '@midnight-ntwrk/midnight-js-contracts';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import {
  type BalancedTransaction,
  createBalancedTx,
  type FinalizedTxData,
  type MidnightProvider,
  type UnbalancedTransaction,
  type WalletProvider,
} from '@midnight-ntwrk/midnight-js-types';
import { type Resource, WalletBuilder } from '@midnight-ntwrk/wallet';
import { type Wallet } from '@midnight-ntwrk/wallet-api/dist/wallet';
import { Transaction as ZswapTransaction } from '@midnight-ntwrk/zswap';
import * as crypto from 'crypto';
import { webcrypto } from 'crypto';
import { type Logger } from 'pino';
import * as Rx from 'rxjs';
import { WebSocket } from 'ws';
import {
  type BabyHealthContract,
  type BabyHealthPrivateStateId,
  type BabyHealthProviders,
  type DeployedBabyHealthContract,
  type State,
  type ExtendedWallet,
} from './common-types.js';
import { type Config, contractConfig } from './config.js';
import { levelPrivateStateProvider } from '@midnight-ntwrk/midnight-js-level-private-state-provider';
import { assertIsContractAddress, toHex } from '@midnight-ntwrk/midnight-js-utils';
import { getLedgerNetworkId, getZswapNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import * as fsAsync from 'node:fs/promises';
import * as fs from 'node:fs';
import { logger } from './logger';
import { type PrivateStateProvider } from '@midnight-ntwrk/midnight-js-types';
import { type PublicDataProvider } from '@midnight-ntwrk/midnight-js-types';
import { type ProofProvider } from '@midnight-ntwrk/midnight-js-types';
import { type Observable } from 'rxjs';
import { type Contract } from '@midnight-ntwrk/midnight-js-types';
import { type BalanceTransactionToProve, type ProvingRecipe, type TransactionToProve, type TokenTransfer, type TransactionIdentifier, type WalletState, type NothingToProve } from '@midnight-ntwrk/wallet-api/dist/types';

let logger: Logger;
globalThis.crypto = webcrypto;

// @ts-expect-error: It's needed to enable WebSocket usage through apollo
globalThis.WebSocket = WebSocket;

export const getCounterLedgerState = async (
  providers: BabyHealthProviders,
  contractAddress: ContractAddress,
): Promise<bigint | null> => {
  assertIsContractAddress(contractAddress);
  logger.info('Checking contract ledger state...');
  const state = await providers.publicDataProvider
    .queryContractState(contractAddress)
    .then((contractState) => (contractState != null ? Baby.ledger(contractState.data).round : null));
  logger.info(`Ledger state: ${state}`);
  return state;
};

export const BabyHealthContractInstance: BabyHealthContract = new Baby.Contract(witnesses);

export const joinContract = async (
  providers: BabyHealthProviders,
  contractAddress: string,
  privateState: any
): Promise<void> => {
  const wallet = providers.walletProvider;
  const state = await wallet.getState();
  
  logger.info(`Your wallet address is: ${state.address}`);
  let balance = state.balances[nativeToken()];
  
  if (balance === undefined || balance === 0n) {
    throw new Error('Insufficient balance to join contract');
  }
  
  const tx = await wallet.createTransaction(contractAddress);
  const provenTx = await wallet.proveTransaction(tx);
  const zswapTx = Transaction.deserialize(provenTx.serialize(getZswapNetworkId()), getLedgerNetworkId());
  await providers.midnightProvider.submitTransaction(zswapTx);
};

export const deploy = async (
  providers: BabyHealthProviders,
  privateState: BabyHealthPrivateState,
): Promise<DeployedBabyHealthContract> => {
  logger.info('Deploying counter contract...');
  const counterContract = await deployContract(providers, {
    contract: BabyHealthContractInstance,
    privateStateId: 'counterPrivateState',
    initialPrivateState: privateState,
  });
  logger.info(`Deployed contract at address: ${counterContract.deployTxData.public.contractAddress}`);
  return counterContract;
};

export const increment = async (BabyContract: DeployedBabyHealthContract): Promise<FinalizedTxData> => {
  logger.info('Incrementing...');
  const finalizedTxData = await BabyHealthContractInstance.callTx.increment();
  logger.info(`Transaction ${finalizedTxData.public.txId} added in block ${finalizedTxData.public.blockHeight}`);
  return finalizedTxData.public;
};

export const displayCounterValue = async (
  providers: BabyHealthProviders,
  counterContract: DeployedBabyHealthContract,
): Promise<{ counterValue: bigint | null; contractAddress: string }> => {
  const contractAddress = counterContract.deployTxData.public.contractAddress;
  const counterValue = await getCounterLedgerState(providers, contractAddress);
  if (counterValue === null) {
    logger.info(`There is no counter contract deployed at ${contractAddress}.`);
  } else {
    logger.info(`Current counter value: ${Number(counterValue)}`);
  }
  return { contractAddress, counterValue };
};

export const createWalletAndMidnightProvider = async (wallet: Wallet): Promise<ExtendedWallet> => {
  const state = await Rx.firstValueFrom(wallet.state());
  return {
    ...wallet,
    getState: async () => {
      const state = await Rx.firstValueFrom(wallet.state());
      return {
        address: state.address,
        balances: state.balances,
        syncProgress: state.syncProgress,
        transactionHistory: state.transactionHistory,
      };
    },
    getStateObservable: () => wallet.state().pipe(
      Rx.map((state) => ({
        address: state.address,
        balances: state.balances,
        syncProgress: state.syncProgress,
        transactionHistory: state.transactionHistory,
      }))
    ),
    createTransaction: async (contractAddress: string) => {
      const tx = await wallet.createTransaction(contractAddress);
      return Transaction.deserialize(tx.serialize(getZswapNetworkId()), getLedgerNetworkId());
    },
    proveTransaction: async (tx: Transaction) => {
      const zswapTx = ZswapTransaction.deserialize(tx.serialize(getLedgerNetworkId()), getZswapNetworkId());
      const provenTx = await wallet.proveTransaction(zswapTx);
      return Transaction.deserialize(provenTx.serialize(getZswapNetworkId()), getLedgerNetworkId());
    },
  };
};

export const waitForSync = (wallet: Wallet) =>
  Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(5_000),
      Rx.tap((state) => {
        const scanned = state.syncProgress?.synced ?? 0n;
        const total = state.syncProgress?.total.toString() ?? 'unknown number';
        const txs = state.transactionHistory.length;
        logger.info(`Wallet scanned ${scanned} indices out of ${total}, transactions=${txs}`);
      }),
      Rx.filter((state) => {
        // Let's allow progress only if wallet is synced fully
        const synced = state.syncProgress?.synced ?? 0n;
        const total = state.syncProgress?.total ?? 50n;
        return state.syncProgress !== undefined && total === synced;
      }),
    ),
  );

export const waitForSyncProgress = async (wallet: Wallet) =>
  await Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(5_000),
      Rx.tap((state) => {
        const scanned = state.syncProgress?.synced ?? 0n;
        const total = state.syncProgress?.total.toString() ?? 'unknown number';
        logger.info(`Wallet scanned ${scanned} indices out of ${total}`);
      }),
      Rx.filter((state) => {
        // Let's allow progress only if syncProgress is defined
        return state.syncProgress !== undefined;
      }),
    ),
  );

export const waitForFunds = (wallet: Wallet) =>
  Rx.firstValueFrom(
    wallet.state().pipe(
      Rx.throttleTime(10_000),
      Rx.tap((state) => {
        const scanned = state.syncProgress?.synced ?? 0n;
        const total = state.syncProgress?.total.toString() ?? 'unknown number';
        logger.info(
          `Wallet processed ${scanned} indices out of ${total}, transactions=${state.transactionHistory.length}`,
        );
      }),
      Rx.filter((state) => {
        // Let's allow progress only if wallet is synced
        const synced = state.syncProgress?.synced;
        const total = state.syncProgress?.total;
        return synced !== undefined && synced === total;
      }),
      Rx.map((s) => s.balances[nativeToken()] ?? 0n),
      Rx.filter((balance) => balance > 0n),
    ),
  );

export const buildWalletAndWaitForFunds = async (
  { indexer, indexerWS, node, proofServer }: Config,
  seed: string,
  filename: string,
): Promise<Wallet & Resource> => {
  const directoryPath = process.env.SYNC_CACHE;
  const wallet = await WalletBuilder.withSeed(seed)
    .withIndexer(indexer, indexerWS)
    .withNode(node)
    .withProofServer(proofServer)
    .withSyncCache(directoryPath)
    .build();
  await waitForFunds(wallet);
  return wallet;
};

export const randomBytes = (length: number): Uint8Array => {
  return crypto.randomBytes(length);
};

export const buildFreshWallet = async (config: Config): Promise<Wallet & Resource> =>
  await buildWalletAndWaitForFunds(config, toHex(randomBytes(32)), '');

export const configureProviders = async (wallet: Wallet & Resource, config: Config) => {
  const walletProvider = await createWalletAndMidnightProvider(wallet);
  const midnightProvider = await createWalletAndMidnightProvider(wallet);
  const privateStateProvider = levelPrivateStateProvider(contractConfig.privateStateStoreName);
  const publicDataProvider = indexerPublicDataProvider(config.indexer, config.indexerWS);
  const zkConfigProvider = NodeZkConfigProvider(contractConfig.zkConfigPath);
  const proofProvider = httpClientProofProvider(config.proofServer);

  return {
    privateStateProvider,
    publicDataProvider,
    zkConfigProvider,
    proofProvider,
    walletProvider,
    midnightProvider,
  };
};

export function setLogger(_logger: Logger) {
  logger = _logger;
}

export const streamToString = async (stream: fs.ReadStream): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
};

export const isAnotherChain = async (wallet: Wallet, offset: number) => {
  const state = await Rx.firstValueFrom(wallet.state());
  return state.syncProgress?.total !== undefined && state.syncProgress.total < BigInt(offset);
};

export const saveState = async (wallet: Wallet, filename: string) => {
  const state = await Rx.firstValueFrom(wallet.state());
  const serializedState = wallet.serializeState();
  await fsAsync.writeFile(filename, serializedState);
  logger.info(`Saved wallet state to ${filename}`);
  return state;
};

export async function recordSubmission(
  providers: BabyHealthProviders,
  contractAddress: string,
  recordId: bigint
): Promise<void> {
  const wallet = providers.walletProvider;
  const state = await wallet.getState();
  
  if (!isWalletSynced(state)) {
    throw new Error('Wallet not synced');
  }
  
  const tx = await wallet.createTransaction(contractAddress);
  const provenTx = await wallet.proveTransaction(tx);
  const zswapTx = Transaction.deserialize(provenTx.serialize(getZswapNetworkId()), getLedgerNetworkId());
  await providers.midnightProvider.submitTransaction(zswapTx);
}

export async function grantPermission(
  providers: BabyHealthProviders,
  contractAddress: string,
  recordId: bigint,
  patientDid: string
): Promise<void> {
  const wallet = providers.walletProvider;
  const state = await wallet.getState();
  
  if (!isWalletSynced(state)) {
    throw new Error('Wallet not synced');
  }
  
  const tx = await wallet.createTransaction(contractAddress);
  const provenTx = await wallet.proveTransaction(tx);
  const zswapTx = Transaction.deserialize(provenTx.serialize(getZswapNetworkId()), getLedgerNetworkId());
  await providers.midnightProvider.submitTransaction(zswapTx);
}

export async function revokePermission(
  providers: BabyHealthProviders,
  contractAddress: string,
  recordId: bigint,
  patientDid: string
): Promise<void> {
  const wallet = providers.walletProvider;
  const state = await wallet.getState();
  
  if (!isWalletSynced(state)) {
    throw new Error('Wallet not synced');
  }
  
  const tx = await wallet.createTransaction(contractAddress);
  const provenTx = await wallet.proveTransaction(tx);
  const zswapTx = Transaction.deserialize(provenTx.serialize(getZswapNetworkId()), getLedgerNetworkId());
  await providers.midnightProvider.submitTransaction(zswapTx);
}

export async function createDID(
  providers: BabyHealthProviders,
  contractAddress: string
): Promise<void> {
  const wallet = providers.walletProvider;
  const state = await wallet.getState();
  
  if (!isWalletSynced(state)) {
    throw new Error('Wallet not synced');
  }
  
  const tx = await wallet.createTransaction(contractAddress);
  const provenTx = await wallet.proveTransaction(tx);
  const zswapTx = Transaction.deserialize(provenTx.serialize(getZswapNetworkId()), getLedgerNetworkId());
  await providers.midnightProvider.submitTransaction(zswapTx);
}

export async function getMappingKey(
  providers: BabyHealthProviders,
  patientDid: string,
  instance: bigint
): Promise<string> {
  const wallet = providers.walletProvider;
  const state = await wallet.getState();
  
  if (!isWalletSynced(state)) {
    throw new Error('Wallet not synced');
  }
  
  return 'mapping-key'; // Placeholder implementation
}

function isWalletSynced(state: State): boolean {
  if (state.syncProgress === undefined) {
    return false;
  }
  const synced = state.syncProgress.synced;
  const total = state.syncProgress.total;
  return total === synced;
}

export function waitForBalance(providers: BabyHealthProviders): Promise<void> {
  return new Promise((resolve) => {
    const subscription = providers.walletProvider.getStateObservable()
      .pipe(
        Rx.map((s: State) => s.balances[nativeToken()] ?? 0n),
        Rx.filter((balance: bigint) => balance > 0n)
      )
      .subscribe(() => {
        subscription.unsubscribe();
        resolve();
      });
  });
}

export function waitForSync(providers: BabyHealthProviders, offset: bigint): Promise<void> {
  return new Promise((resolve) => {
    const subscription = providers.walletProvider.getStateObservable()
      .subscribe((newState: State) => {
        if ((newState.syncProgress?.total ?? 0n) >= offset - 1) {
          logger.info(`SyncProgress.total: ${newState.syncProgress?.total}`);
          subscription.unsubscribe();
          resolve();
        }
      });
  });
}

export async function joinContract(providers: BabyHealthProviders, contractAddress: string): Promise<void> {
  const { walletProvider } = providers;
  await waitForSync(walletProvider);
  await waitForBalance(walletProvider);
  // TODO: Implement contract joining logic
}

export async function recordSubmission(providers: BabyHealthProviders, contractAddress: string, data: any): Promise<void> {
  const { walletProvider } = providers;
  await waitForSync(walletProvider);
  await waitForBalance(walletProvider);
  // TODO: Implement submission recording logic
}

export async function grantPermission(providers: BabyHealthProviders, contractAddress: string, targetAddress: string): Promise<void> {
  const { walletProvider } = providers;
  await waitForSync(walletProvider);
  await waitForBalance(walletProvider);
  // TODO: Implement permission granting logic
}

export async function revokePermission(providers: BabyHealthProviders, contractAddress: string, targetAddress: string): Promise<void> {
  const { walletProvider } = providers;
  await waitForSync(walletProvider);
  await waitForBalance(walletProvider);
  // TODO: Implement permission revocation logic
}

export async function createDID(providers: BabyHealthProviders, contractAddress: string): Promise<void> {
  const { walletProvider } = providers;
  await waitForSync(walletProvider);
  await waitForBalance(walletProvider);
  // TODO: Implement DID creation logic
}

export async function getMappingKey(providers: BabyHealthProviders, contractAddress: string): Promise<void> {
  const { walletProvider } = providers;
  await waitForSync(walletProvider);
  await waitForBalance(walletProvider);
  // TODO: Implement mapping key retrieval logic
}

export async function waitForBalance(wallet: Wallet): Promise<void> {
  const state = await wallet.state();
  if (state.balances.size === 0) {
    throw new Error('No balance available');
  }
}

export async function waitForSync(wallet: Wallet): Promise<void> {
  const state = await wallet.state();
  if (!state.syncProgress) {
    throw new Error('Wallet not synced');
  }
  if (state.syncProgress.current < state.syncProgress.total) {
    throw new Error('Wallet still syncing');
  }
}

export async function createProviders(
  contractConfig: {
    privateStateStoreName: string;
    zkConfigPath: string;
  }
): Promise<BabyHealthProviders> {
  const privateStateProvider = levelPrivateStateProvider(contractConfig.privateStateStoreName);
  const publicDataProvider = levelPublicDataProvider();
  const zkConfigProvider = new NodeZkConfigProvider(contractConfig.zkConfigPath);
  const proofProvider = createProofProvider();
  const walletProvider = await createWalletProvider();
  const midnightProvider = await createMidnightProvider();

  return {
    privateStateProvider,
    publicDataProvider,
    zkConfigProvider,
    proofProvider,
    walletProvider,
    midnightProvider,
  };
}

export async function saveWalletState(wallet: Wallet, filename: string): Promise<void> {
  const serializedState = await wallet.serializeState();
  await fsAsync.writeFile(filename, serializedState);
}

export async function loadWalletState(filename: string): Promise<Wallet> {
  const serializedState = await fsAsync.readFile(filename, 'utf-8');
  return WalletBuilder.fromSerializedState(serializedState);
}

export async function createWalletProvider(): Promise<WalletProvider & MidnightProvider & ExtendedWallet> {
  const seed = await generateSeed();
  const wallet = await WalletBuilder.withSeed(seed);
  return {
    ...wallet,
    getState: async () => {
      const state = await wallet.state();
      return {
        address: state.address,
        balances: new Map(Object.entries(state.balances)),
        syncProgress: state.syncProgress,
        transactionHistory: state.transactionHistory,
      };
    },
    getStateObservable: () => {
      return new Observable<State>((subscriber) => {
        // TODO: Implement state observation logic
        return () => {
          // TODO: Implement cleanup logic
        };
      });
    },
    createTransaction: async (contractAddress: string) => {
      // TODO: Implement transaction creation logic
      return {} as Transaction;
    },
    proveTransaction: async (recipe: ProvingRecipe) => {
      // TODO: Implement transaction proving logic
      return {} as Transaction;
    },
    submitTransaction: async (tx: Transaction) => {
      // TODO: Implement transaction submission logic
      return {} as TransactionIdentifier;
    },
    balanceTransaction: async (tx: Transaction, newCoins: CoinInfo[]) => {
      // TODO: Implement transaction balancing logic
      return {} as BalanceTransactionToProve;
    },
    transferTransaction: async (outputs: TokenTransfer[]) => {
      // TODO: Implement transfer transaction logic
      return {} as TransactionToProve;
    },
    serializeState: async () => {
      // TODO: Implement state serialization logic
      return '';
    },
  };
}

export async function createMidnightProvider(): Promise<WalletProvider & MidnightProvider & ExtendedWallet> {
  // TODO: Implement midnight provider creation logic
  return createWalletProvider();
}

export async function waitForSyncWithOffset(providers: BabyHealthProviders, offset: bigint): Promise<void> {
  const { walletProvider } = providers;
  const state = await walletProvider.getState();
  if (!state.syncProgress) {
    throw new Error('Wallet not synced');
  }
  if (state.syncProgress.total < offset - 1n) {
    throw new Error('Wallet still syncing');
  }
}
