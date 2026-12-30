import Map "mo:core/Map";
import List "mo:core/List";

import AccessControl "mo:caffeineai-authorization/access-control";

module {
  public type OldActor = {
    accessControlState : AccessControl.AccessControlState;
    trades : Map.Map<Nat, NewTradeRow>;
    mediaByTrade : Map.Map<Nat, List.List<MediaRow>>;
    audioByTrade : Map.Map<Nat, List.List<AudioRow>>;
    skippedTrades : Map.Map<Nat, SkippedRow>;
    apiTokens : Map.Map<Principal, TokenRow>;
    tradeState : TradeState;
  };

  public type NewTradeRow = {
    id : Nat;
    owner : Principal;
    symbol : Text;
    direction : { #long; #short };
    entryPrice : Float;
    exitPrice : ?Float;
    positionSize : Float;
    entryAtNs : Int;
    exitAtNs : ?Int;
    holdTimeSecs : ?Nat;
    realizedPnl : ?Float;
    preTradeThesis : { thesis : Text; counterReasons : [{ text : Text }] };
    confidenceRating : Nat;
    tradeOrigin : { #selfGenerated; #sociallyInfluenced };
    originSourceNote : ?Text;
    preSessionEmotion : { state : EmotionalState; note : Text; capturedAtNs : Int };
    duringTradeEmotion : ?{ state : EmotionalState; note : Text; capturedAtNs : Int };
    outcomeReasoning : ?Text;
    isDraft : Bool;
    shareableUrl : ?Text;
    createdAtNs : Int;
    updatedAtNs : Int;
  };

  public type MediaRow = {
    id : Nat;
    tradeId : Nat;
    mediaType : { #screenshot; #gif; #videoClip; #annotatedImage };
    storageKey : Text;
    originalStorageKey : ?Text;
    caption : ?Text;
    uploadedAtNs : Int;
    source : { #userUpload; #chromeExtension };
    chartMetadata : ?{ symbol : ?Text; timeframe : ?Text; price : ?Float };
  };

  public type AudioRow = {
    id : Nat;
    tradeId : Nat;
    audioStorageKey : Text;
    transcript : Text;
    recordedAtNs : Int;
    durationSecs : Nat;
  };

  public type SkippedRow = {
    id : Nat;
    owner : Principal;
    symbol : Text;
    note : Text;
    fomoTagged : Bool;
    theoreticalPnl : ?Float;
    skippedAtNs : Int;
  };

  public type TokenRow = {
    tokenHash : Text;
    createdAtNs : Int;
  };

  public type TradeState = {
    var nextTradeId : Nat;
    var nextMediaId : Nat;
    var nextAudioId : Nat;
    var nextSkippedTradeId : Nat;
  };

  public type EmotionalState = {
    #calm;
    #anxious;
    #euphoric;
    #fearful;
    #greedy;
    #neutral;
  };

  /// Preserve existing records and initialize per-user journal storage.
  public type File = { version : Text; chunks : [Blob] };
  public type Vault = Map.Map<Text, File>;
  public type NewActor = OldActor and { journalFiles : Map.Map<Principal, Vault> };
  public func migration(old : OldActor) : NewActor {
    let journalFiles : Map.Map<Principal, Vault> = Map.empty();
    { old with journalFiles = journalFiles }
  };
}
