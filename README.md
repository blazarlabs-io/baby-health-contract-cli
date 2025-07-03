# Baby Health - Role-Based Token System

This project implements a role-based token system for baby health management using Midnight Network's Compact language. The system allows minting soulbound NFTs (role tokens) that grant specific permissions to different stakeholders in a child's health management.

## Features

- **Role-Based Access Control**: Mint tokens for different roles (custodian, pediatrician, researcher, admin)
- **Soulbound NFTs**: Tokens are non-transferable and bound to specific recipients
- **Time-Limited Permissions**: Tokens have expiration dates for security
- **Authority Management**: Centralized authority control for token minting and revocation
- **Child DID Integration**: Links tokens to specific child identities

## Contract Functions

### Core Functions

1. **`mintRoleToken(recipient, role, childDid, validUntil)`**
   - Mints a new role token for a specific recipient
   - Only the contract authority can mint tokens
   - Validates role types and expiration dates
   - Returns a unique token ID

2. **`createChildDid()`**
   - Creates a unique child identifier (DID)
   - Uses the contract's secret key and current round

3. **`getRoleToken(tokenId)`**
   - Retrieves role token details by token ID

4. **`hasValidRole(user, role, childDid)`**
   - Checks if a user has a valid role for a specific child
   - Validates token expiration

5. **`revokeRoleToken(tokenId)`**
   - Revokes a role token (only authority can do this)

6. **`transferAuthority(newAuthority)`**
   - Transfers contract authority to a new address

7. **`getAuthority()`**
   - Returns the current contract authority

## Supported Roles

- **custodian**: Primary caregiver with full access
- **pediatrician**: Medical professional access
- **researcher**: Research and analytics access
- **admin**: Administrative and management access

## Usage Example

```typescript
import { mintRoleTokenExample } from "./src/baby-cli/src/mint-example.js";

// Run the complete example
await mintRoleTokenExample();
```

## Contract Structure

### State Variables

- `round: Counter` - Tracks contract rounds for uniqueness
- `roleTokens: Map<Bytes<32>, RoleToken>` - Stores all minted role tokens
- `authority: Bytes<32>` - Contract authority for minting/revoking

### RoleToken Structure

```compact
struct RoleToken {
  recipient: Bytes<32>,    // Token recipient address
  role: Bytes<32>,         // Role type (custodian, pediatrician, etc.)
  childDid: Bytes<32>,     // Associated child DID
  validUntil: Uint<64>,    // Token expiration timestamp
  mintedAt: Uint<64>       // Token creation timestamp
}
```

## Security Features

1. **Authority Control**: Only the contract authority can mint or revoke tokens
2. **Role Validation**: Only predefined roles are accepted
3. **Time Validation**: Tokens must have future expiration dates
4. **Unique Token IDs**: Each token has a unique identifier based on recipient, role, child, and round
5. **Soulbound Nature**: Tokens are non-transferable

## Deployment

1. **Build the contract**:
   ```bash
   cd src/contract
   # Build using Midnight Network toolchain
   ```

2. **Deploy to network**:
   ```bash
   cd src/baby-cli
   npm run deploy
   ```

3. **Mint tokens**:
   ```bash
   npm run mint-token
   ```

## Configuration

The system supports different network configurations:

- **StandaloneConfig**: Local development setup
- **TestnetRemoteConfig**: Midnight Network testnet

Update the configuration in `src/baby-cli/src/config.ts` as needed.

## API Integration

The contract provides a TypeScript API for easy integration:

```typescript
import { 
  deploy, 
  mintRoleToken, 
  createChildDid,
  hasValidRole 
} from "./src/baby-cli/src/api.js";

// Deploy contract
const contract = await deploy(providers, privateState);

// Create child DID
const childDid = await createChildDid(contract);

// Mint role token
const tokenId = await mintRoleToken(
  contract,
  recipientAddress,
  roleType,
  childDid,
  expirationTimestamp
);

// Check role validity
const hasRole = await hasValidRole(contract, user, role, childDid);
```

## Error Handling

The contract includes comprehensive error handling:

- Invalid role types
- Expired tokens
- Unauthorized operations
- Non-existent tokens
- Invalid expiration dates

## Network Requirements

- Midnight Network node access
- Indexer service
- Proof server
- Wallet with sufficient funds for transactions

## Development

To contribute to this project:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details. 