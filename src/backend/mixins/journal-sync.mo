import Array "mo:core/Array";
import Iter "mo:core/Iter";
import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Text "mo:core/Text";
import Files "../lib/journal-files";

mixin (journalFiles : Map.Map<Principal, Files.Vault>) {
  func privateFiles(owner : Principal) : Files.Vault {
    if (owner.isAnonymous()) Runtime.trap("Sign in to sync your journal");
    switch (journalFiles.get(owner)) {
      case (?files) files;
      case null {
        let files = Map.empty<Text, Files.File>();
        journalFiles.add(owner, files);
        files
      };
    }
  };
  public shared query ({caller}) func pyList() : async [(Text, Text, Nat)] {
    privateFiles(caller).entries().filterMap<(Text, Files.File), (Text, Text, Nat)>(func ((name, file)) {
      if (name.startsWith(#text "~")) null else ?(name, file.version, file.chunks.size())
    }).toArray()
  };
  public shared query ({caller}) func pyRead(name : Text, version : Text, index : Nat) : async Blob {
    switch (privateFiles(caller).get(name)) {
      case (?f) { if (f.version != version) Runtime.trap("Journal changed"); f.chunks[index] };
      case null Runtime.trap("File removed");
    }
  };
  // Uploads are invisible until the entire revision is committed.
  public shared ({caller}) func pyChunk(name : Text, version : Text, index : Nat, data : Blob) : async () {
    if (name.size() > 130 or name.startsWith(#text "~") or version.size() != 36 or index >= 256 or data.size() > 262144) Runtime.trap("Invalid journal chunk");
    let files = privateFiles(caller);
    let key = "~" # name;
    let chunks = switch (files.get(key)) { case (?f) { if (f.version == version) f.chunks else [] }; case null [] };
    if (index == 0) files.add(key, {version; chunks = [data]})
    else if (index == chunks.size()) files.add(key, {version; chunks = chunks.concat([data])})
    else Runtime.trap("Retry interrupted upload")
  };
  public shared ({caller}) func pyCommit(name : Text, version : Text, previous : Text, count : Nat) : async () {
    let files = privateFiles(caller);
    if (name.startsWith(#text "~")) Runtime.trap("Invalid name");
    let old = switch (files.get(name)) { case (?f) f.version; case null "" };
    if (old != previous) Runtime.trap("Concurrent update; retry");
    switch (files.get("~" # name)) {
      case (?f) {
        if (f.version != version or f.chunks.size() != count) Runtime.trap("Incomplete upload");
        files.add(name, f); files.remove("~" # name)
      };
      case null Runtime.trap("Missing upload");
    }
  };
  public shared ({caller}) func pyRemoveImage(name : Text, previous : Text) : async () {
    if (not name.endsWith(#text ".image") or name.startsWith(#text "~")) Runtime.trap("Invalid screenshot");
    let files = privateFiles(caller);
    switch (files.get(name)) {
      case (?f) { if (f.version == previous) files.remove(name) };
      case null {};
    }
  };
}
