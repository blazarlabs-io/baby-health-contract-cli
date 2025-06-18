import { BabyHealth } from '@midnight-ntwrk/baby-contract';
import { DeployedContract, FoundContract } from '@midnight-ntwrk/midnight-js-contracts';
import { type Contract, type Witnesses, type MidnightProviders, type ImpureCircuitId } from '@midnight-ntwrk/midnight-js-types';

export type BabyHealthPrivateState = { privateBaby: bigint;};

export const BabyHealthPrivateStateId = 'BabyHealthPrivateState';

export type BabyHealthCircuits = ImpureCircuitId<BabyHealth.Contract<BabyHealthPrivateState>>;

export type BabyHealthContract = BabyHealth.Contract<BabyHealthPrivateState>;

export type BabyHealthProviders = MidnightProviders<BabyHealthCircuits, typeof BabyHealthPrivateStateId, BabyHealthPrivateState>;

export type DeployedBabyHealthContract = DeployedContract<BabyHealthContract> | FoundContract<BabyHealthContract>;

// import { type PrivateStateProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type PublicDataProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
// import { type ProofProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type WalletProvider, type MidnightProvider } from '@midnight-ntwrk/midnight-js-types';
// import { type Wallet } from '@midnight-ntwrk/wallet-api/dist/wallet';
// import { type Observable } from 'rxjs';
// import { type Contract } from '@midnight-ntwrk/midnight-js-types';
// import { type CoinInfo, type Transaction } from '@midnight-ntwrk/zswap';
// import { type BalanceTransactionToProve, type ProvingRecipe, type TransactionToProve, type TokenTransfer, type TransactionIdentifier, type WalletState, type NothingToProve } from '@midnight-ntwrk/wallet-api/dist/types';

// export type BabyHealthPrivateState = {
//   privateCounter: bigint;
// };

// export type State = {
//   address: string;
//   balances: Map<string, bigint>;
//   syncProgress?: {
//     total: bigint;
//     current: bigint;
//   };
//   transactionHistory: Array<{
//     hash: string;
//     timestamp: number;
//   }>;
// };

// export interface ExtendedWallet extends Wallet {
//   getState(): Promise<State>;
//   getStateObservable(): Observable<State>;
//   createTransaction(contractAddress: string): Promise<Transaction>;
//   proveTransaction(recipe: ProvingRecipe): Promise<Transaction>;
//   submitTransaction(tx: Transaction): Promise<TransactionIdentifier>;
//   balanceTransaction(tx: Transaction, newCoins: CoinInfo[]): Promise<BalanceTransactionToProve | NothingToProve>;
//   transferTransaction(outputs: TokenTransfer[]): Promise<TransactionToProve>;
//   serializeState(): Promise<string>;
// }

// export type BabyHealthProviders = {
//   privateStateProvider: PrivateStateProvider<string, any>;
//   publicDataProvider: PublicDataProvider;
//   zkConfigProvider: NodeZkConfigProvider<string>;
//   proofProvider: ProofProvider<string>;
//   walletProvider: WalletProvider & MidnightProvider & ExtendedWallet;
//   midnightProvider: WalletProvider & MidnightProvider & ExtendedWallet;
// };

// export type BabyHealthContract = Contract<BabyHealthPrivateState>;
