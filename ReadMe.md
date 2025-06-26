# Node >= 18 LTS and corepack enabled

```shell
brew install node           # or use NVM/ASDF
corepack enable             # gives you Yarn 4 out of the box

npm install -g @midnight-ntwrk/compact-cli   # Compact compiler & dev server
compact --version           # sanity-check the install
```

# Contract Part

Create the index.tx, witnesses.tx, main.compact, and empty managed/main folder.
if the compile is success, 4 sub folders is created in managed/main folder.

```shell
npm run compact
```

```shell
npm run build
```

# BABY-CLI Part

Have to install Yarn because of npm doesn't support the "workspace:"

```shell
yarn build
```

```shell
yarn test
```

```shell
yarn testnet-remote
```

# Contract Deployment 

```shell
baby-cli deploy build/**.json \
  --network testnet \
  --signer walletAdmiin \
  --label ***
```

# Mint Role

```shell
baby-cli call RoleTokenManager mintRole \
  --args recipient=addr_test... \
         role='pediatrician' \
         childDID='did:child:001' \
         validUntil='2025-12-31T00:00:00Z'
```

# Query Role

```shell
baby-cli call RoleTokenManager getRole --args tokenId=<token_id>
```

# Grant Access

```shell
midnight-cli call ConfidentialityAccessManager grant_access \
  --args child_did='0xABC123...' \
         role='pediatrician' \
         grantee='addr_test1...' \
         valid_until='2025-12-31T00:00:00Z'
```

# Revoke Access

```shell
midnight-cli call ConfidentialityAccessManager revoke_access \
  --args child_did='0xABC123...' \
         role='pediatrician' \
         grantee='addr_test1...'
```

# Check Access

```shell
midnight-cli call ConfidentialityAccessManager has_access \
  --args child_did='0xABC123...' \
         role='pediatrician'
```

# ZK Proof Research

```shell
midnight-cli call ZKProofContract prove_heart_rate_over \
  --args child_did='0xAABB...' \
         threshold=160 \
         commit_hash='0xDEADBEEF...' \
         encrypted_cid='0xIPFSHASH...'
```