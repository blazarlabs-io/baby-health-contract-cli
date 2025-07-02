 <!-- type transfer from Uint<64> to Bytes<32> --> name as Field as Bytes<32> -->
``` shell
export circuit createChildDid(
  childName     : Bytes<32>,
  childBirthday : Uint<64>,
  childGender   : Bytes<32>
): Bytes<32> {
  return disclose(publicKey(childName, childBirthday as Field as Bytes<32>, childGender));
}
```

<!-- type matching -->
```shell
Uint<64> --> Bigint
Bytes<32> --. Uint8Array


