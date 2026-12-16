package ro.accesspower.agent.glance

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle

/**
 * Access Power Agent — Android Home Screen Widget built with Google Jetpack Glance.
 * Target: Samsung Galaxy A34 5G (One UI 6.0 / Android 14).
 */
class APAgentGlanceWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            GlanceTheme {
                WidgetContent()
            }
        }
    }

    @Composable
    private fun WidgetContent() {
        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(androidx.glance.color.ColorProvider(0xFF120F24.toInt()))
                .padding(12.dp)
        ) {
            Column(modifier = GlanceModifier.fillMaxSize()) {
                // Header
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "AP AGENT",
                        style = TextStyle(
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            color = androidx.glance.color.ColorProvider(0xFFFFFFFF.toInt())
                        )
                    )
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    Text(
                        text = "Hei AP (Activ)",
                        style = TextStyle(
                            fontSize = 11.sp,
                            color = androidx.glance.color.ColorProvider(0xFF34D399.toInt())
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.height(8.dp))

                // Status Card
                Box(
                    modifier = GlanceModifier
                        .fillMaxWidth()
                        .background(androidx.glance.color.ColorProvider(0xFF1E173D.toInt()))
                        .padding(8.dp)
                ) {
                    Column {
                        Text(
                            text = "Legea 448/2006: 1.423 Mari Contribuabili",
                            style = TextStyle(
                                fontSize = 11.sp,
                                color = androidx.glance.color.ColorProvider(0xFFC084FC.toInt())
                            )
                        )
                        Text(
                            text = "Apasă pentru comandă vocală rapidă",
                            style = TextStyle(
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = androidx.glance.color.ColorProvider(0xFFE2E8F0.toInt())
                            )
                        )
                    }
                }
            }
        }
    }
}

class APAgentWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = APAgentGlanceWidget()
}
