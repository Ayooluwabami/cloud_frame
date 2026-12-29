import Foundation
import Security
import CryptoKit

// No signing, certificate creation, network access or key export.
enum SetupError: Error { case unavailable, accessControl, badArguments, duplicate, unsafeStorage }
let mode = CommandLine.arguments.last
guard mode == "--prepare" || mode == "--check" || mode == "--probe" else { throw SetupError.badArguments }
guard SecureEnclave.isAvailable else { print("Secure Enclave unavailable"); exit(2) }
if mode == "--probe" { print("Secure Enclave available"); exit(0) }
umask(0o077)
let fm = FileManager.default
let directory = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/CloudFrame/CA-v1")
if mode == "--prepare" {
 try fm.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
}
let attributes = try fm.attributesOfItem(atPath:directory.path)
guard attributes[.type] as? FileAttributeType == .typeDirectory,
      (attributes[.ownerAccountID] as? NSNumber)?.uint32Value == getuid(),
      (attributes[.posixPermissions] as? NSNumber)?.intValue == 0o700 else { throw SetupError.unsafeStorage }
var records = [[String:String]]()
for role in ["client","server"] {
 let file = directory.appendingPathComponent(role + ".enclave")
 if mode == "--prepare" && !fm.fileExists(atPath:file.path) {
  var error:Unmanaged<CFError>?
  guard let acl=SecAccessControlCreateWithFlags(nil,kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
    [.privateKeyUsage,.userPresence],&error) else { throw SetupError.accessControl }
  let key=try SecureEnclave.P256.Signing.PrivateKey(accessControl:acl)
  try key.dataRepresentation.write(to:file,options:.withoutOverwriting)
 }
 let attrs=try fm.attributesOfItem(atPath:file.path)
 guard attrs[.type] as? FileAttributeType == .typeRegular,
       (attrs[.ownerAccountID] as? NSNumber)?.uint32Value == getuid(),
       (attrs[.posixPermissions] as? NSNumber)?.intValue == 0o600 else { throw SetupError.unsafeStorage }
 let reference=try Data(contentsOf:file)
 let key=try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation:reference)
 let publicKey=key.publicKey
 let fingerprint=SHA256.hash(data:publicKey.derRepresentation).map{String(format:"%02x",$0)}.joined()
 if records.contains(where:{$0["spkiSha256"] == fingerprint}) { throw SetupError.duplicate }
 records.append(["role":role,"algorithm":"ECDSA-P256","spkiSha256":fingerprint,
   "publicKey":publicKey.pemRepresentation,"storage":"Secure Enclave","status":"key-only"])
}
let output=try JSONSerialization.data(withJSONObject:records,options:[.prettyPrinted,.sortedKeys])
FileHandle.standardOutput.write(output)
