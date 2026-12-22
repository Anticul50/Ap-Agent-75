package com.accesspower.aura.benchmark

object APRomanianSeedCorpus {
    fun create(): List<APRomanianTestCase> {
        return listOf(
            APRomanianTestCase(
                id = "RO-001",
                referenceText = "Bună dimineața, AURA. Ce avem de făcut astăzi?",
                category = APRomanianTestCategory.GENERAL_CONVERSATION
            ),
            APRomanianTestCase(
                id = "RO-002",
                referenceText = "Verifică toate mesajele primite și identifică prioritățile.",
                category = APRomanianTestCategory.VOICE_COMMANDS
            ),
            APRomanianTestCase(
                id = "RO-003",
                referenceText = "Accesul, accesibilitatea și autonomia sunt principii fundamentale.",
                category = APRomanianTestCategory.ACCESSIBILITY
            ),
            APRomanianTestCase(
                id = "RO-004",
                referenceText = "Analizează prevederile Legii 448 din 2006.",
                category = APRomanianTestCategory.LEGAL,
                expectedEntities = listOf("448", "2006")
            ),
            APRomanianTestCase(
                id = "RO-005",
                referenceText = "Pregătește strategia pentru Romanian Accessibility Summit.",
                category = APRomanianTestCategory.PROFESSIONAL_VOCABULARY,
                expectedEntities = listOf("Romanian Accessibility Summit")
            ),
            APRomanianTestCase(
                id = "RO-006",
                referenceText = "Bugetul maxim este de șase euro pe lună.",
                category = APRomanianTestCategory.NUMBERS
            ),
            APRomanianTestCase(
                id = "RO-007",
                referenceText = "Integrează Sherpa ONNX cu AP Agent și AP Orchestrator.",
                category = APRomanianTestCategory.TECHNOLOGY,
                expectedEntities = listOf("Sherpa ONNX", "AP Agent", "AP Orchestrator")
            ),
            APRomanianTestCase(
                id = "RO-008",
                referenceText = "Microsoft, Lenovo, BCR și Zitec.",
                category = APRomanianTestCategory.PROPER_NAMES,
                expectedEntities = listOf("Microsoft", "Lenovo", "BCR", "Zitec")
            ),
            APRomanianTestCase(
                id = "RO-009",
                referenceText = "Oprește răspunsul și continuă să mă asculți.",
                category = APRomanianTestCategory.VOICE_COMMANDS
            ),
            APRomanianTestCase(
                id = "RO-010",
                referenceText = "Nu mai asculta. Oprește microfonul.",
                category = APRomanianTestCategory.VOICE_COMMANDS
            ),
            APRomanianTestCase(
                id = "RO-011",
                referenceText = "Știința, înțelegerea și îmbunătățirea continuă.",
                category = APRomanianTestCategory.GENERAL_CONVERSATION
            ),
            APRomanianTestCase(
                id = "RO-012",
                referenceText = "Evenimentul începe pe 24 iunie 2027.",
                category = APRomanianTestCategory.DATES
            ),
            APRomanianTestCase(
                id = "RO-013",
                referenceText = "Calculează valoarea fără TVA și valoarea totală.",
                category = APRomanianTestCategory.BUSINESS
            ),
            APRomanianTestCase(
                id = "RO-014",
                referenceText = "Hei AURA, repetă ultimul răspuns.",
                category = APRomanianTestCategory.VOICE_COMMANDS
            ),
            APRomanianTestCase(
                id = "RO-015",
                referenceText = "Stai puțin, nu asta am vrut să spun. Reformulează.",
                category = APRomanianTestCategory.SPONTANEOUS_SPEECH
            )
        )
    }
}
