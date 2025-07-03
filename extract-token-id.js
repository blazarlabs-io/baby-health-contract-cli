#!/usr/bin/env node

/**
 * Extract Token ID from Transaction Data
 * 
 * This script helps extract the token ID return value from mintRoleToken transactions
 */

const crypto = require('crypto');

// Function to generate token ID (same logic as contract)
function generateTokenId(recipient, role, childDid) {
  // Convert inputs to Bytes<32>
  const recipientBytes = Buffer.from(recipient.padEnd(32, '\0')).slice(0, 32);
  const roleBytes = Buffer.from(role.padEnd(32, '\0')).slice(0, 32);
  const childDidBytes = Buffer.from(childDid.padEnd(32, '\0')).slice(0, 32);
  
  // Create domain tag
  const domainTag = Buffer.from("role:token:".padEnd(32, '\0')).slice(0, 32);
  
  // Combine all bytes
  const combined = Buffer.concat([domainTag, recipientBytes, roleBytes, childDidBytes]);
  
  // Hash the combined bytes (simplified version)
  return crypto.createHash('sha256').update(combined).digest('hex');
}

// Function to extract token ID from transaction data
function extractTokenIdFromTransaction(finalizedTxData) {
  console.log("🔍 Analyzing Transaction Data...");
  console.log("=================================");
  
  // Check public data
  console.log("\n📋 Public Transaction Data:");
  console.log(`Transaction ID: ${finalizedTxData.public.txId}`);
  console.log(`Block Height: ${finalizedTxData.public.blockHeight}`);
  console.log(`Status: ${finalizedTxData.public.status}`);
  
  // Check if there's private data with return value
  if (finalizedTxData.private) {
    console.log("\n🔐 Private Transaction Data:");
    console.log("Private data available:", !!finalizedTxData.private);
    
    // Try different ways to access the return value
    if (finalizedTxData.private.returnValue) {
      const tokenId = Buffer.from(finalizedTxData.private.returnValue).toString('hex');
      console.log(`✅ Token ID found: ${tokenId}`);
      return tokenId;
    }
    
    // Check other possible properties
    const privateKeys = Object.keys(finalizedTxData.private);
    console.log("Available private data keys:", privateKeys);
    
    for (const key of privateKeys) {
      const value = finalizedTxData.private[key];
      console.log(`${key}:`, value);
    }
  }
  
  // If we can't find the return value, generate it from inputs
  console.log("\n⚠️  Could not extract token ID from transaction data");
  console.log("You can generate the token ID using the same inputs:");
  console.log("generateTokenId(recipient, role, childDid)");
  
  return null;
}

// Function to generate token ID from known inputs
function generateTokenIdFromInputs(recipient, role, childDid) {
  console.log("\n🔧 Generating Token ID from Inputs:");
  console.log("====================================");
  console.log(`Recipient: ${recipient}`);
  console.log(`Role: ${role}`);
  console.log(`Child DID: ${childDid}`);
  
  const tokenId = generateTokenId(recipient, role, childDid);
  console.log(`Generated Token ID: ${tokenId}`);
  
  return tokenId;
}

// Example usage
function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log("Usage:");
    console.log("  node extract-token-id.js --generate <recipient> <role> <childDid>");
    console.log("  node extract-token-id.js --extract <transactionData>");
    console.log("\nExamples:");
    console.log("  node extract-token-id.js --generate 'wallet123' 'pediatrician' 'child456'");
    console.log("  node extract-token-id.js --extract '{\"public\": {...}}'");
  } else if (args[0] === '--generate' && args.length >= 4) {
    const recipient = args[1];
    const role = args[2];
    const childDid = args[3];
    generateTokenIdFromInputs(recipient, role, childDid);
  } else if (args[0] === '--extract' && args[1]) {
    try {
      const transactionData = JSON.parse(args[1]);
      extractTokenIdFromTransaction(transactionData);
    } catch (error) {
      console.error("Error parsing transaction data:", error.message);
    }
  } else {
    console.log("Invalid arguments. Use --help for usage information.");
  }
}

// Export functions for use in other scripts
module.exports = {
  extractTokenIdFromTransaction,
  generateTokenIdFromInputs,
  generateTokenId
};

// Run if called directly
if (require.main === module) {
  main();
} 