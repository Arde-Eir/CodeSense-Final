/** Share the same native screen-video encoding policy across classrooms and administrator help. */
export async function configureScreenShareSender(sender: RTCRtpSender): Promise<void> {
  if (!sender.track || sender.track.kind !== 'video') throw new TypeError('Screen sharing requires a live video sender.')
  sender.track.contentHint = 'text'
  const parameters = sender.getParameters()
  parameters.encodings = parameters.encodings.map(encoding => ({ ...encoding, maxBitrate: 6_000_000, maxFramerate: 30, scaleResolutionDownBy: 1 }))
  parameters.degradationPreference = 'maintain-resolution'
  await sender.setParameters(parameters)
}
