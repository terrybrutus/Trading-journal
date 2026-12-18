import Map "mo:core/Map";
module {
  public type File = { version : Text; chunks : [Blob] };
  public type Vault = Map.Map<Text, File>;
}
