import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Previous "20260721_000001";
import Files "../lib/journal-files";
module {
  public type OldActor = Previous.NewActor;
  public type NewActor = OldActor and { journalFiles : Map.Map<Principal, Files.Vault> };
  public func migration(old : OldActor) : NewActor {
    { old with journalFiles = Map.empty<Principal, Files.Vault>() }
  };
}
