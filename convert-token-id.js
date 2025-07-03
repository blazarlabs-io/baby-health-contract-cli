#!/usr/bin/env node

/**
 * Convert Token ID from Uint8Array to Readable Formats
 * 
 * This script converts the Uint8Array token ID to various readable formats
 */

// Your Uint8Array from the transaction output
const tokenIdBytes = new Uint8Array([
  95,  86, 111, 187, 233, 99, 193,  70,
  153,  38, 237,  42, 166, 50,  53,  39,
  43, 105,  39, 182, 208,  0, 106, 139,
  177, 244, 145, 202, 140, 13, 101,   2
]);

console.log("🎫 Token ID Conversion");
console.log("======================");

// Convert to different formats
const tokenIdHex = Buffer.from(tokenIdBytes).toString('hex');
const tokenIdBase64 = Buffer.from(tokenIdBytes).toString('base64');
const tokenIdDecimal = Array.from(tokenIdBytes).join(', ');

console.log("📋 Raw Uint8Array:");
console.log(tokenIdBytes);
console.log();

console.log("🔢 Hex Format (most common):");
console.log(tokenIdHex);
console.log();

console.log("📄 Base64 Format:");
console.log(tokenIdBase64);
console.log();

console.log("🔢 Decimal Format:");
console.log(tokenIdDecimal);
console.log();

console.log("📊 Summary:");
console.log("============");
console.log(`Hex Length: ${tokenIdHex.length} characters`);
console.log(`Base64 Length: ${tokenIdBase64.length} characters`);
console.log(`Decimal Length: ${tokenIdDecimal.length} characters`);
console.log();

// Function to convert hex back to Uint8Array
function hexToUint8Array(hex) {
  return new Uint8Array(hex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
}

// Function to convert base64 back to Uint8Array
function base64ToUint8Array(base64) {
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

console.log("🔄 Verification (converting back):");
console.log("==================================");
console.log("Hex -> Uint8Array:", Array.from(hexToUint8Array(tokenIdHex)));
console.log("Base64 -> Uint8Array:", Array.from(base64ToUint8Array(tokenIdBase64)));
console.log();

// Export functions for use in other scripts
module.exports = {
  tokenIdHex,
  tokenIdBase64,
  tokenIdDecimal,
  tokenIdBytes,
  hexToUint8Array,
  base64ToUint8Array
};

// Run if called directly
if (require.main === module) {
  // The script runs automatically when executed
} 